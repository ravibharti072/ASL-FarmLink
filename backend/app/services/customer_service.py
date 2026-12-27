"""Service layer for Customer Management (MVP), CSV import, duplicate checks, and portal login."""

import csv
import io
from datetime import timedelta
from decimal import Decimal, InvalidOperation
from uuid import UUID

from fastapi import status
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.exceptions import AppException, ConflictException, NotFoundException
from app.core.security import (
    UserRole,
    generate_opaque_token,
    hash_password,
    hash_secret_token,
    normalize_email,
    normalize_mobile,
    validate_password_strength,
)
from app.models.customer import Customer, CustomerStatus
from app.models.identity import AccountCategory, AccountStatus, User, UserProfile
from app.models.rbac import ScopeType
from app.models.session import PasswordResetToken
from app.repositories.customer_repo import CustomerRepository
from app.repositories.rbac_repo import RoleRepository, ScopeRepository
from app.repositories.session_repo import PasswordResetRepository
from app.repositories.user_repo import UserRepository
from app.schemas.customer import (
    CustomerAccountProvisionRequest,
    CustomerCreateRequest,
    CustomerCSVErrorItem,
    CustomerCSVImportResponse,
    CustomerUpdateRequest,
)
from app.services.audit_service import AuditService
from app.services.authorization_service import (
    AuthenticatedActor,
    AuthorizationPolicyService,
)
from app.services.session_service import SessionService
from app.utils.datetime import utc_now


class CustomerService:
    """Business logic for commercial customer onboarding, CSV import, and optional portal login."""

    def __init__(self, db: Session, settings: Settings | None = None) -> None:
        self.db = db
        self.settings = settings or get_settings()
        self.repo = CustomerRepository(db)
        self.user_repo = UserRepository(db)
        self.role_repo = RoleRepository(db)
        self.scope_repo = ScopeRepository(db)
        self.reset_repo = PasswordResetRepository(db)
        self.session_service = SessionService(db, settings=self.settings)
        self.audit = AuditService(db)

    def create_customer(
        self,
        payload: CustomerCreateRequest,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> Customer:
        norm_mobile = normalize_mobile(payload.mobile_number) or payload.mobile_number.strip()
        if self.repo.get_by_mobile(norm_mobile) is not None:
            raise ConflictException(
                message="A customer with this mobile number already exists."
            )

        norm_gstin = payload.gstin.strip().upper() if payload.gstin else None
        if norm_gstin and self.repo.get_by_gstin(norm_gstin) is not None:
            raise ConflictException(message="A customer with this GSTIN already exists.")

        customer = Customer(
            customer_code=self.repo.generate_next_code(),
            business_name=payload.business_name.strip(),
            contact_person_name=payload.contact_person_name.strip(),
            mobile_number=norm_mobile,
            alternate_mobile_number=normalize_mobile(payload.alternate_mobile_number),
            email=normalize_email(payload.email),
            customer_type=payload.customer_type,
            delivery_address=payload.delivery_address.strip(),
            gps_location=payload.gps_location.strip() if payload.gps_location else None,
            gstin=norm_gstin,
            preferred_ordering_method=payload.preferred_ordering_method,
            status=payload.status,
            notes=payload.notes.strip() if payload.notes else None,
            preferred_delivery_time=(
                payload.preferred_delivery_time.strip()
                if payload.preferred_delivery_time
                else None
            ),
            delivery_instructions=(
                payload.delivery_instructions.strip()
                if payload.delivery_instructions
                else None
            ),
            preferred_payment_method=payload.preferred_payment_method,
            payment_terms=payload.payment_terms,
            credit_limit=payload.credit_limit,
            payment_due_days=payload.payment_due_days,
            created_by=actor.user.id,
        )
        self.repo.create(customer)
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="customer",
            target_entity_id=customer.id,
            action="customer.created",
            ip_address=ip_address,
            details={
                "customer_code": customer.customer_code,
                "customer_type": customer.customer_type,
            },
        )
        return customer

    def get_customer(self, customer_id: UUID, actor: AuthenticatedActor) -> Customer:
        AuthorizationPolicyService.assert_can_access_customer(actor, str(customer_id))
        customer = self.repo.get_by_id(customer_id)
        if customer is None:
            raise NotFoundException(message="Customer not found.")
        return customer

    def update_customer(
        self,
        customer_id: UUID,
        payload: CustomerUpdateRequest,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> Customer:
        AuthorizationPolicyService.assert_can_access_customer(actor, str(customer_id))
        customer = self.repo.get_by_id(customer_id)
        if customer is None:
            raise NotFoundException(message="Customer not found.")

        if payload.mobile_number is not None:
            norm_mobile = normalize_mobile(payload.mobile_number) or payload.mobile_number.strip()
            existing = self.repo.get_by_mobile(norm_mobile)
            if existing is not None and existing.id != customer.id:
                raise ConflictException(
                    message="Another customer already uses this mobile number."
                )
            customer.mobile_number = norm_mobile

        if payload.gstin is not None:
            norm_gstin = payload.gstin.strip().upper() or None
            if norm_gstin:
                existing_g = self.repo.get_by_gstin(norm_gstin)
                if existing_g is not None and existing_g.id != customer.id:
                    raise ConflictException(message="Another customer already uses this GSTIN.")
            customer.gstin = norm_gstin

        if payload.business_name is not None:
            customer.business_name = payload.business_name.strip()
        if payload.contact_person_name is not None:
            customer.contact_person_name = payload.contact_person_name.strip()
        if payload.alternate_mobile_number is not None:
            customer.alternate_mobile_number = normalize_mobile(payload.alternate_mobile_number)
        if payload.email is not None:
            customer.email = normalize_email(payload.email)
        if payload.customer_type is not None:
            customer.customer_type = payload.customer_type
        if payload.delivery_address is not None:
            customer.delivery_address = payload.delivery_address.strip()
        if payload.gps_location is not None:
            customer.gps_location = payload.gps_location.strip() or None
        if payload.preferred_ordering_method is not None:
            customer.preferred_ordering_method = payload.preferred_ordering_method
        if payload.status is not None:
            customer.status = payload.status
        if payload.notes is not None:
            customer.notes = payload.notes.strip() or None
        if payload.preferred_delivery_time is not None:
            customer.preferred_delivery_time = payload.preferred_delivery_time.strip() or None
        if payload.delivery_instructions is not None:
            customer.delivery_instructions = payload.delivery_instructions.strip() or None
        if payload.preferred_payment_method is not None:
            customer.preferred_payment_method = payload.preferred_payment_method
        if payload.payment_terms is not None:
            customer.payment_terms = payload.payment_terms
            if payload.payment_terms != "credit":
                customer.credit_limit = None
                customer.payment_due_days = None
        if payload.credit_limit is not None and customer.payment_terms == "credit":
            customer.credit_limit = payload.credit_limit
        if payload.payment_due_days is not None and customer.payment_terms == "credit":
            customer.payment_due_days = payload.payment_due_days

        self.db.flush()
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="customer",
            target_entity_id=customer.id,
            action="customer.updated",
            ip_address=ip_address,
            details={"customer_code": customer.customer_code},
        )
        return customer

    def set_status(
        self,
        customer_id: UUID,
        new_status: CustomerStatus,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> Customer:
        AuthorizationPolicyService.assert_can_access_customer(actor, str(customer_id))
        customer = self.repo.get_by_id(customer_id)
        if customer is None:
            raise NotFoundException(message="Customer not found.")
        customer.status = new_status.value
        self.db.flush()
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="customer",
            target_entity_id=customer.id,
            action=f"customer.{new_status.value}",
            ip_address=ip_address,
            details={"customer_code": customer.customer_code},
        )
        return customer

    def provision_portal_account(
        self,
        customer_id: UUID,
        payload: CustomerAccountProvisionRequest,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> Customer:
        AuthorizationPolicyService.assert_can_access_customer(actor, str(customer_id))
        customer = self.repo.get_by_id(customer_id)
        if customer is None:
            raise NotFoundException(message="Customer not found.")
        if customer.linked_user_id is not None:
            raise ConflictException(
                message="This customer already has a linked portal account."
            )

        violations = validate_password_strength(payload.password, settings=self.settings)
        if violations:
            raise AppException(
                message=" ".join(violations),
                code="WEAK_PASSWORD",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        if self.user_repo.get_by_mobile(customer.mobile_number) is not None:
            raise ConflictException(
                message="A user account with this mobile number already exists."
            )
        if customer.email and self.user_repo.get_by_email(customer.email) is not None:
            raise ConflictException(
                message="A user account with this email already exists."
            )

        user = User(
            full_name=customer.contact_person_name,
            email=customer.email,
            mobile_number=customer.mobile_number,
            account_category=AccountCategory.CUSTOMER.value,
            status=AccountStatus.ACTIVE.value,
            preferred_language=payload.preferred_language,
            password_hash=hash_password(payload.password),
            email_verified=bool(customer.email),
            mobile_verified=True,
            created_by=actor.user.id,
        )
        self.user_repo.create(
            user,
            UserProfile(organization_name=customer.business_name, designation="Customer"),
        )
        role = self.role_repo.get_by_slug(UserRole.CUSTOMER.value)
        if role:
            self.role_repo.replace_user_roles(user.id, [role.id], assigned_by=actor.user.id)
        self.scope_repo.replace_user_scopes(
            user.id,
            [(ScopeType.CUSTOMER_ORG.value, str(customer.id))],
            created_by=actor.user.id,
        )

        customer.linked_user_id = user.id
        self.db.flush()

        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="customer",
            target_entity_id=customer.id,
            action="customer_account.provisioned",
            ip_address=ip_address,
            details={"linked_user_id": str(user.id)},
        )
        return customer

    def set_portal_account_active(
        self,
        customer_id: UUID,
        active: bool,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> User:
        AuthorizationPolicyService.assert_can_access_customer(actor, str(customer_id))
        customer = self.repo.get_by_id(customer_id)
        if customer is None or customer.linked_user_id is None:
            raise NotFoundException(message="Linked customer portal account not found.")
        user = self.user_repo.get_by_id(customer.linked_user_id)
        if user is None:
            raise NotFoundException(message="Linked customer portal account not found.")

        if active:
            user.status = AccountStatus.ACTIVE.value
            user.deactivated_at = None
            user.deactivation_reason = None
        else:
            user.status = AccountStatus.DEACTIVATED.value
            user.deactivated_at = utc_now()
            user.deactivation_reason = "Deactivated via customer management"
            self.session_service.revoke_all_for_user(
                user.id, actor_id=actor.user.id, reason="customer_account_deactivated"
            )
        self.db.flush()

        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="customer",
            target_entity_id=customer.id,
            action="customer_account.activated" if active else "customer_account.deactivated",
            ip_address=ip_address,
            details={"linked_user_id": str(user.id)},
        )
        return user

    def initiate_portal_password_reset(
        self,
        customer_id: UUID,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> str:
        AuthorizationPolicyService.assert_can_access_customer(actor, str(customer_id))
        customer = self.repo.get_by_id(customer_id)
        if customer is None or customer.linked_user_id is None:
            raise NotFoundException(message="Linked customer portal account not found.")

        raw_token = generate_opaque_token(32)
        reset_token = PasswordResetToken(
            user_id=customer.linked_user_id,
            token_hash=hash_secret_token(raw_token, settings=self.settings),
            expires_at=utc_now()
            + timedelta(minutes=self.settings.PASSWORD_RESET_EXPIRE_MINUTES),
            requested_ip=ip_address,
        )
        self.reset_repo.create(reset_token)
        if self.settings.NOTIFICATIONS_ENABLED:
            from app.integrations.notifications import NotificationClient

            NotificationClient(settings=self.settings).send_password_reset_notification(
                full_name=customer.contact_person_name or customer.business_name,
                email=customer.email,
                mobile_number=customer.mobile_number,
                raw_token=raw_token,
            )
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="customer",
            target_entity_id=customer.id,
            action="customer_account.password_reset_initiated",
            ip_address=ip_address,
        )
        return raw_token

    def import_csv(
        self,
        csv_content: str,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> CustomerCSVImportResponse:
        reader = csv.DictReader(io.StringIO(csv_content.strip()))
        if not reader.fieldnames:
            raise AppException(
                message="CSV header row is missing.",
                code="INVALID_CSV",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        required_cols = {
            "business_name",
            "contact_person_name",
            "mobile_number",
            "customer_type",
            "delivery_address",
        }
        missing_cols = required_cols - {c.strip() for c in reader.fieldnames if c}
        if missing_cols:
            raise AppException(
                message=f"CSV is missing required columns: {', '.join(sorted(missing_cols))}",
                code="INVALID_CSV",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        created_count = 0
        skipped_count = 0
        errors: list[CustomerCSVErrorItem] = []

        for idx, raw_row in enumerate(reader, start=2):
            row = {k.strip(): (v.strip() if v is not None else "") for k, v in raw_row.items() if k}
            credit_limit_val: Decimal | None = None
            if row.get("credit_limit"):
                try:
                    credit_limit_val = Decimal(row["credit_limit"])
                except InvalidOperation:
                    skipped_count += 1
                    errors.append(
                        CustomerCSVErrorItem(row=idx, message="Invalid credit_limit decimal value.")
                    )
                    continue

            due_days_val: int | None = None
            if row.get("payment_due_days"):
                try:
                    due_days_val = int(row["payment_due_days"])
                except ValueError:
                    skipped_count += 1
                    errors.append(
                        CustomerCSVErrorItem(row=idx, message="Invalid payment_due_days integer.")
                    )
                    continue

            try:
                req = CustomerCreateRequest(
                    business_name=row.get("business_name", ""),
                    contact_person_name=row.get("contact_person_name", ""),
                    mobile_number=row.get("mobile_number", ""),
                    alternate_mobile_number=row.get("alternate_mobile_number") or None,
                    email=row.get("email") or None,
                    customer_type=row.get("customer_type") or "restaurant",  # type: ignore[arg-type]
                    delivery_address=row.get("delivery_address", ""),
                    gps_location=row.get("gps_location") or None,
                    gstin=row.get("gstin") or None,
                    preferred_ordering_method=row.get("preferred_ordering_method") or "whatsapp",  # type: ignore[arg-type]
                    status=row.get("status") or "active",  # type: ignore[arg-type]
                    notes=row.get("notes") or None,
                    preferred_delivery_time=row.get("preferred_delivery_time") or None,
                    delivery_instructions=row.get("delivery_instructions") or None,
                    preferred_payment_method=row.get("preferred_payment_method") or "upi",  # type: ignore[arg-type]
                    payment_terms=row.get("payment_terms") or "immediate",  # type: ignore[arg-type]
                    credit_limit=credit_limit_val,
                    payment_due_days=due_days_val,
                )
            except ValidationError as exc:
                skipped_count += 1
                msg = "; ".join(e.get("msg", "Invalid value") for e in exc.errors())
                errors.append(CustomerCSVErrorItem(row=idx, message=msg))
                continue

            try:
                self.create_customer(req, actor, ip_address=ip_address)
                created_count += 1
            except ConflictException as exc:
                skipped_count += 1
                errors.append(CustomerCSVErrorItem(row=idx, message=exc.message))

        return CustomerCSVImportResponse(
            created_count=created_count,
            skipped_count=skipped_count,
            errors=errors,
        )
