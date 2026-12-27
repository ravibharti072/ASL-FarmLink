"""Services for dashboard summary, notifications, and company settings."""

from uuid import UUID

from sqlalchemy.orm import Session

from app.core.exceptions import NotFoundException
from app.models.identity import InvitationStatus
from app.models.system import CompanySettings, Notification
from app.repositories.audit_repo import AuditRepository
from app.repositories.customer_repo import CustomerRepository
from app.repositories.farmer_repo import FarmerRepository
from app.repositories.order_repo import OrderRepository
from app.repositories.procurement_repo import ProcurementRepository
from app.repositories.system_repo import CompanySettingsRepository, NotificationRepository
from app.repositories.user_repo import InvitationRepository
from app.schemas.system import (
    CompanySettingsUpdateRequest,
    DashboardActivityItem,
    DashboardAttentionItem,
    DashboardKpis,
    DashboardSummaryResponse,
)
from app.services.audit_service import AuditService
from app.services.authorization_service import AuthenticatedActor, AuthorizationPolicyService


class NotificationService:
    """Reusable internal notification service for order, procurement, and system events."""

    def __init__(self, db: Session) -> None:
        self.repo = NotificationRepository(db)

    def create_notification(
        self,
        *,
        user_id: UUID | None,
        title: str,
        message: str,
        category: str = "system",
        link_href: str | None = None,
    ) -> Notification:
        return self.repo.create(
            Notification(
                user_id=user_id,
                title=title.strip(),
                message=message.strip(),
                category=category,
                link_href=link_href,
            )
        )

    def list_user_notifications(
        self, user_id: UUID, *, include_broadcast: bool = True
    ) -> tuple[list[Notification], int]:
        return self.repo.list_for_user(user_id, limit=25, include_broadcast=include_broadcast)

    def mark_read(
        self, notification_id: UUID, user_id: UUID, *, include_broadcast: bool = True
    ) -> None:
        updated = self.repo.mark_read(
            notification_id, user_id, include_broadcast=include_broadcast
        )
        if not updated:
            existing = self.repo.get_for_user(
                notification_id, user_id, include_broadcast=include_broadcast
            )
            if existing is None:
                raise NotFoundException(message="Notification not found.")

    def mark_all_read(self, user_id: UUID, *, include_broadcast: bool = True) -> int:
        return self.repo.mark_all_read(user_id, include_broadcast=include_broadcast)


class CompanySettingsService:
    """Manages singleton company branding and operational defaults."""

    def __init__(self, db: Session) -> None:
        self.db = db
        self.repo = CompanySettingsRepository(db)
        self.audit = AuditService(db)

    def get_settings(self) -> CompanySettings:
        return self.repo.get_or_create_default()

    def update_settings(
        self,
        payload: CompanySettingsUpdateRequest,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> CompanySettings:
        row = self.repo.get_or_create_default()
        row.company_name = payload.company_name.strip()
        row.logo_url = payload.logo_url.strip() if payload.logo_url else None
        row.contact_number = payload.contact_number.strip() if payload.contact_number else None
        row.email = payload.email.strip().lower() if payload.email else None
        row.business_address = (
            payload.business_address.strip() if payload.business_address else None
        )
        row.currency = payload.currency
        row.timezone = payload.timezone
        row.order_cutoff_time = payload.order_cutoff_time
        row.minimum_order_value = payload.minimum_order_value
        row.default_packing_mode = payload.default_packing_mode
        row.updated_by = actor.user.id
        self.db.flush()

        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="company_settings",
            target_entity_id=row.id,
            action="company_settings.updated",
            ip_address=ip_address,
            details={
                "company_name": row.company_name,
                "default_packing_mode": row.default_packing_mode,
            },
        )
        return row


class DashboardService:
    """Aggregates real backend metrics from implemented modules only (no fake data)."""

    def __init__(self, db: Session) -> None:
        self.db = db
        self.customer_repo = CustomerRepository(db)
        self.farmer_repo = FarmerRepository(db)
        self.order_repo = OrderRepository(db)
        self.procurement_repo = ProcurementRepository(db)
        self.audit_repo = AuditRepository(db)
        self.invitation_repo = InvitationRepository(db)

    def get_summary(self, actor: AuthenticatedActor) -> DashboardSummaryResponse:
        kpis = DashboardKpis()
        avail_listings: int | None = None
        attention_items: list[DashboardAttentionItem] = []
        is_internal = AuthorizationPolicyService.is_internal_actor(actor)
        has_company_scope = AuthorizationPolicyService.has_company_scope(actor)

        if is_internal and has_company_scope and actor.has_permission("farmers.read"):
            _total, active, inactive, avail = self.farmer_repo.get_summary_counts()
            kpis.active_farmers = active
            avail_listings = avail
            if inactive > 0:
                attention_items.append(
                    DashboardAttentionItem(
                        key="inactive_farmers",
                        title="Inactive farmer profiles",
                        count=inactive,
                        href="/admin/farmers",
                        severity="warning",
                    )
                )

        if is_internal and has_company_scope and actor.has_permission("customers.read"):
            _ctotal, cactive, cinactive = self.customer_repo.get_summary_counts()
            kpis.active_customers = cactive
            if cinactive > 0:
                attention_items.append(
                    DashboardAttentionItem(
                        key="inactive_customers",
                        title="Inactive customer accounts",
                        count=cinactive,
                        href="/admin/customers",
                        severity="warning",
                    )
                )

        today_orders_summary_available = False
        if is_internal and has_company_scope and actor.has_permission("orders.read"):
            from app.utils.datetime import to_business_timezone, utc_now

            today_ist = to_business_timezone(utc_now()).date()
            orders_cnt, sales_inr, pending_orders_cnt = (
                self.order_repo.get_dashboard_counts_for_date(today_ist)
            )
            kpis.today_orders = orders_cnt
            kpis.today_sales_inr = sales_inr
            today_orders_summary_available = True
            if pending_orders_cnt > 0:
                attention_items.append(
                    DashboardAttentionItem(
                        key="pending_orders",
                        title="Pending customer orders awaiting confirmation",
                        count=pending_orders_cnt,
                        href="/admin/orders?status=pending",
                        severity="warning",
                    )
                )

        pending_procurement_summary_available = False
        if is_internal and has_company_scope and actor.has_permission("procurement.read"):
            from app.utils.datetime import to_business_timezone, utc_now

            today_ist = to_business_timezone(utc_now()).date()
            proc_cost, awaiting_po = self.procurement_repo.get_dashboard_procurement_stats(
                today_ist
            )
            kpis.procurement_cost_inr = proc_cost
            pending_procurement_summary_available = True
            if awaiting_po > 0:
                attention_items.append(
                    DashboardAttentionItem(
                        key="awaiting_farmer_confirmations",
                        title="Purchase orders awaiting farmer confirmation",
                        count=awaiting_po,
                        href="/admin/procurement/purchase-orders?status=awaiting_confirmation",
                        severity="warning",
                    )
                )

        if actor.has_permission("users.create"):
            _invs, pending_inv_count = self.invitation_repo.list_invitations(
                status=InvitationStatus.PENDING.value, offset=0, limit=1
            )
            if pending_inv_count > 0:
                attention_items.append(
                    DashboardAttentionItem(
                        key="pending_invitations",
                        title="Pending staff invitations",
                        count=pending_inv_count,
                        href="/admin/invitations",
                        severity="info",
                    )
                )

        recent_activity: list[DashboardActivityItem] = []
        if actor.has_permission("audit_logs.read"):
            logs, _ = self.audit_repo.list_audit_logs(offset=0, limit=8)
            recent_activity = [
                DashboardActivityItem(
                    id=str(log.id),
                    action=log.action,
                    target_entity_type=log.target_entity_type,
                    created_at=log.created_at,
                )
                for log in logs
            ]

        return DashboardSummaryResponse(
            kpis=kpis,
            produce_availability_listings=avail_listings,
            today_orders_summary_available=today_orders_summary_available,
            pending_procurement_summary_available=pending_procurement_summary_available,
            recent_activity=recent_activity,
            attention_items=attention_items,
        )
