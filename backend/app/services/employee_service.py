"""Business logic for Employee master records (partner, staff, driver) and account linking."""

from uuid import UUID

from fastapi import status
from sqlalchemy.orm import Session

from app.core.exceptions import AppException, ConflictException, NotFoundException
from app.core.security import normalize_email, normalize_mobile
from app.models.employee import Employee, EmployeeStatus, EmployeeType
from app.models.identity import AccountCategory, AccountStatus, User
from app.repositories.employee_repo import EmployeeRepository
from app.repositories.session_repo import SessionRepository
from app.schemas.employee import (
    EmployeeCreateRequest,
    EmployeeLinkUserRequest,
    EmployeeResponse,
    EmployeeSummaryResponse,
    EmployeeUpdateRequest,
    UnlinkedUserOption,
)
from app.services.audit_service import AuditService
from app.services.authorization_service import AuthenticatedActor
from app.utils.datetime import utc_now

_INTERNAL_USER_CATEGORIES = {
    AccountCategory.PLATFORM_ADMIN.value,
    AccountCategory.INTERNAL_STAFF.value,
    AccountCategory.DRIVER.value,
}


class EmployeeService:
    def __init__(self, db: Session) -> None:
        self.db = db
        self.repo = EmployeeRepository(db)
        self.sessions = SessionRepository(db)
        self.audit = AuditService(db)

    def _to_response(self, emp: Employee, user: User | None) -> EmployeeResponse:
        return EmployeeResponse(
            id=emp.id,
            employee_code=emp.employee_code,
            full_name=emp.full_name,
            mobile_number=emp.mobile_number,
            email=emp.email,
            employee_type=emp.employee_type,
            designation=emp.designation,
            department=emp.department,
            joining_date=emp.joining_date,
            status=emp.status,
            notes=emp.notes,
            linked_user_id=emp.linked_user_id,
            linked_user_email=user.email if user else None,
            linked_user_name=user.full_name if user else None,
            linked_user_status=user.status if user else None,
            created_at=emp.created_at,
            updated_at=emp.updated_at,
        )

    def get_summary(self) -> EmployeeSummaryResponse:
        emps = self.repo.list_employees()
        return EmployeeSummaryResponse(
            total=len(emps),
            active=sum(1 for e in emps if e.status == EmployeeStatus.ACTIVE.value),
            partners=sum(1 for e in emps if e.employee_type == EmployeeType.PARTNER.value),
            staff=sum(1 for e in emps if e.employee_type == EmployeeType.STAFF.value),
            drivers=sum(1 for e in emps if e.employee_type == EmployeeType.DRIVER.value),
            unlinked=sum(
                1
                for e in emps
                if e.linked_user_id is None and e.status == EmployeeStatus.ACTIVE.value
            ),
        )

    def list_employees(
        self,
        *,
        employee_type: str | None = None,
        status_filter: str | None = None,
        unlinked_only: bool = False,
    ) -> list[EmployeeResponse]:
        emps = self.repo.list_employees(
            employee_type=employee_type,
            status=status_filter,
            unlinked_only=unlinked_only,
        )
        user_ids = {e.linked_user_id for e in emps if e.linked_user_id is not None}
        users = self.repo.get_users_by_ids(user_ids)
        return [
            self._to_response(e, users.get(e.linked_user_id) if e.linked_user_id else None)
            for e in emps
        ]

    def list_unlinked_users(self) -> list[UnlinkedUserOption]:
        users = self.repo.list_unlinked_internal_users()
        return [
            UnlinkedUserOption(
                id=u.id,
                full_name=u.full_name,
                email=u.email,
                mobile_number=u.mobile_number,
                account_category=u.account_category,
                status=u.status,
            )
            for u in users
        ]

    def create_employee(
        self, payload: EmployeeCreateRequest, actor: AuthenticatedActor
    ) -> EmployeeResponse:
        mobile = normalize_mobile(payload.mobile_number)
        if not mobile:
            raise AppException(
                message="A valid mobile number is required.",
                code="INVALID_MOBILE",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        if self.repo.get_by_mobile(mobile) is not None:
            raise ConflictException(
                message="An employee with this mobile number already exists."
            )
        email = normalize_email(payload.email) if payload.email else None

        emp = Employee(
            employee_code=self.repo.next_employee_code(),
            full_name=payload.full_name.strip(),
            mobile_number=mobile,
            email=email,
            employee_type=payload.employee_type.value,
            designation=payload.designation.strip() if payload.designation else None,
            department=payload.department.strip() if payload.department else None,
            joining_date=payload.joining_date,
            status=EmployeeStatus.ACTIVE.value,
            notes=payload.notes.strip() if payload.notes else None,
            created_by=actor.user.id,
        )
        self.repo.create(emp)
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="employee",
            target_entity_id=emp.id,
            action="employee.created",
            details={
                "employee_code": emp.employee_code,
                "employee_type": emp.employee_type,
            },
        )
        return self._to_response(emp, None)

    def update_employee(
        self,
        employee_id: UUID,
        payload: EmployeeUpdateRequest,
        actor: AuthenticatedActor,
    ) -> EmployeeResponse:
        emp = self.repo.get_by_id(employee_id, for_update=True)
        if emp is None:
            raise NotFoundException(message="Employee not found.")

        if payload.full_name is not None:
            emp.full_name = payload.full_name.strip()
        if payload.mobile_number is not None:
            mobile = normalize_mobile(payload.mobile_number)
            if not mobile:
                raise AppException(
                    message="A valid mobile number is required.",
                    code="INVALID_MOBILE",
                    status_code=status.HTTP_400_BAD_REQUEST,
                )
            existing = self.repo.get_by_mobile(mobile)
            if existing is not None and existing.id != emp.id:
                raise ConflictException(
                    message="Another employee already uses this mobile number."
                )
            emp.mobile_number = mobile
        if payload.email is not None:
            emp.email = normalize_email(payload.email) if payload.email.strip() else None
        if payload.employee_type is not None:
            emp.employee_type = payload.employee_type.value
        if payload.designation is not None:
            emp.designation = payload.designation.strip() or None
        if payload.department is not None:
            emp.department = payload.department.strip() or None
        if payload.joining_date is not None:
            emp.joining_date = payload.joining_date
        if payload.notes is not None:
            emp.notes = payload.notes.strip() or None
        if payload.status is not None:
            emp.status = payload.status.value

        # If marked exited and linked to a non-admin user, suspend login & revoke sessions
        user = self.db.get(User, emp.linked_user_id) if emp.linked_user_id else None
        if (
            payload.status == EmployeeStatus.EXITED
            and user is not None
            and user.account_category != AccountCategory.PLATFORM_ADMIN.value
            and user.status == AccountStatus.ACTIVE.value
        ):
            user.status = AccountStatus.SUSPENDED.value
            self.sessions.revoke_all_for_user(user.id)

        self.db.flush()
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="employee",
            target_entity_id=emp.id,
            action="employee.updated",
            details={"employee_code": emp.employee_code, "status": emp.status},
        )
        return self._to_response(emp, user)

    def link_existing_user(
        self,
        employee_id: UUID,
        payload: EmployeeLinkUserRequest,
        actor: AuthenticatedActor,
    ) -> EmployeeResponse:
        """Safely attach an existing user account (e.g., current Super Admin) with no data loss."""
        emp = self.repo.get_by_id(employee_id, for_update=True)
        if emp is None:
            raise NotFoundException(message="Employee not found.")
        if emp.linked_user_id is not None:
            raise ConflictException(
                message="This employee record is already linked to a login account."
            )

        user = self.db.get(User, payload.user_id)
        if user is None:
            raise NotFoundException(message="Selected user account was not found.")
        if user.account_category not in _INTERNAL_USER_CATEGORIES:
            raise AppException(
                message="Only platform admin, internal staff, or driver users can be linked here.",
                code="INVALID_USER_CATEGORY",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        if self.repo.get_by_linked_user_id(user.id) is not None:
            raise ConflictException(
                message="This user account is already linked to another employee record."
            )
        if (
            user.account_category == AccountCategory.PLATFORM_ADMIN.value
            and emp.employee_type != EmployeeType.PARTNER.value
        ):
            raise AppException(
                message=(
                    "A Super Admin account can only be linked to an employee of type 'partner'."
                ),
                code="PARTNER_EMPLOYEE_REQUIRED",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        emp.linked_user_id = user.id
        self.db.flush()
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="employee",
            target_entity_id=emp.id,
            action="employee.user_linked",
            details={
                "employee_code": emp.employee_code,
                "linked_user_id": str(user.id),
                "account_category": user.account_category,
            },
        )
        return self._to_response(emp, user)

    def delete_employee(
        self, employee_id: UUID, actor: AuthenticatedActor
    ) -> dict[str, str]:
        emp = self.repo.get_by_id(employee_id, for_update=True)
        if emp is None:
            raise NotFoundException(message="Employee not found.")
        if emp.linked_user_id is not None:
            raise ConflictException(
                message=(
                    "Cannot delete an employee who has a linked login account. "
                    "Mark them Exited instead."
                )
            )
        emp.deleted_at = utc_now()
        emp.status = EmployeeStatus.INACTIVE.value
        self.db.flush()
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="employee",
            target_entity_id=emp.id,
            action="employee.deleted",
            details={"employee_code": emp.employee_code},
        )
        return {"message": f"Employee {emp.employee_code} deleted."}
