"""Canonical permission registry and default role-permission matrix for ASL FarmLink."""

from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import UserRole
from app.models.rbac import Permission, Role, RolePermission


@dataclass(frozen=True)
class PermissionDef:
    """Definition of a single granular permission."""

    code: str
    name: str
    group_name: str
    description: str
    is_high_risk: bool = False
    is_active_module: bool = True


PERMISSION_REGISTRY: tuple[PermissionDef, ...] = (
    # Administration (Active in Phase 02)
    PermissionDef("users.read", "View Users", "Administration", "View user accounts and profiles."),
    PermissionDef(
        "users.create",
        "Invite & Create Users",
        "Administration",
        "Invite internal staff and create managed accounts.",
        is_high_risk=True,
    ),
    PermissionDef(
        "users.update",
        "Update Users",
        "Administration",
        "Edit user profiles, scopes, and account states.",
        is_high_risk=True,
    ),
    PermissionDef(
        "users.deactivate",
        "Deactivate & Suspend Users",
        "Administration",
        "Suspend or deactivate user accounts.",
        is_high_risk=True,
    ),
    PermissionDef(
        "users.sessions.revoke",
        "Revoke User Sessions",
        "Administration",
        "Force-logout user devices and revoke sessions.",
        is_high_risk=True,
    ),
    PermissionDef("roles.read", "View Roles", "Administration", "View system and custom roles."),
    PermissionDef(
        "roles.create",
        "Create Roles",
        "Administration",
        "Create custom staff roles.",
        is_high_risk=True,
    ),
    PermissionDef(
        "roles.update",
        "Update Roles",
        "Administration",
        "Edit roles and role permission matrices.",
        is_high_risk=True,
    ),
    PermissionDef(
        "roles.assign",
        "Assign Roles",
        "Administration",
        "Assign or remove roles on user accounts.",
        is_high_risk=True,
    ),
    PermissionDef(
        "permissions.read",
        "View Permissions",
        "Administration",
        "View the platform permission registry.",
    ),
    PermissionDef(
        "settings.manage",
        "Manage Settings",
        "Administration",
        "Configure platform and security policies.",
        is_high_risk=True,
    ),
    # Security (Active in Phase 02)
    PermissionDef(
        "audit_logs.read",
        "View Audit Logs",
        "Security",
        "Inspect immutable administrative audit logs.",
        is_high_risk=True,
    ),
    PermissionDef(
        "security_events.read",
        "View Security Events",
        "Security",
        "Inspect authentication and security anomaly events.",
        is_high_risk=True,
    ),
    # Farmers (Active in Phase 04 MVP)
    PermissionDef(
        "farmers.read",
        "View Farmers",
        "Farmers",
        "View farmer profiles and supply records.",
    ),
    PermissionDef(
        "farmers.create",
        "Create Farmers",
        "Farmers",
        "Onboard farmer profiles.",
    ),
    PermissionDef(
        "farmers.update",
        "Update Farmers",
        "Farmers",
        "Update farmer profiles.",
    ),
    # Customers (Active in Phase 05 MVP)
    PermissionDef(
        "customers.read",
        "View Customers",
        "Customers",
        "View commercial customer organizations.",
    ),
    PermissionDef(
        "customers.create",
        "Create Customers",
        "Customers",
        "Onboard commercial customers.",
    ),
    PermissionDef(
        "customers.update",
        "Update Customers",
        "Customers",
        "Update customer organizations and preferences.",
    ),
    # Products & Pricing (Products active in Phase 06 MVP)
    PermissionDef("products.read", "View Products", "Products", "View produce catalog and grades."),
    PermissionDef(
        "products.manage",
        "Manage Products",
        "Products",
        "Create and update produce catalog.",
    ),
    PermissionDef(
        "pricing.read",
        "View Pricing",
        "Pricing",
        "View procurement and customer pricing.",
    ),
    PermissionDef(
        "pricing.manage",
        "Manage Pricing",
        "Pricing",
        "Propose and set product pricing.",
        is_high_risk=True,
    ),
    PermissionDef(
        "pricing.approve",
        "Approve Pricing",
        "Pricing",
        "Approve published pricing.",
        is_high_risk=True,
    ),
    # Sales & Orders (Active in Phase 09 & 10 MVP)
    PermissionDef(
        "orders.read",
        "View Orders",
        "Sales",
        "View commercial customer orders.",
    ),
    PermissionDef(
        "orders.create",
        "Create Orders",
        "Sales",
        "Create customer sales orders.",
    ),
    PermissionDef(
        "orders.update",
        "Update Orders",
        "Sales",
        "Modify order items and schedules.",
    ),
    PermissionDef(
        "orders.cancel",
        "Cancel Orders",
        "Sales",
        "Cancel customer orders.",
        is_high_risk=True,
    ),
    # Procurement (Active in Phase 11 & 12 MVP)
    PermissionDef(
        "procurement.read",
        "View Procurement",
        "Procurement",
        "View procurement plans and purchase orders.",
    ),
    PermissionDef(
        "procurement.manage",
        "Manage Procurement",
        "Procurement",
        "Create and manage farm purchase orders.",
    ),
    PermissionDef(
        "procurement.approve",
        "Approve Procurement",
        "Procurement",
        "Approve farm purchase orders.",
        is_high_risk=True,
    ),
    # Warehouse, Inventory & QC
    PermissionDef(
        "inventory.read",
        "View Inventory",
        "Inventory",
        "View warehouse stock and crate balances.",
    ),
    PermissionDef(
        "inventory.manage",
        "Manage Inventory",
        "Inventory",
        "Receive, sort, and pack warehouse stock.",
    ),
    PermissionDef(
        "inventory.adjust",
        "Adjust Inventory",
        "Inventory",
        "Record stock wastage or manual adjustments.",
        is_high_risk=True,
    ),
    PermissionDef(
        "quality.inspect",
        "Quality Inspection",
        "Quality Control",
        "Perform produce grading and acceptance/rejection.",
    ),
    # Logistics
    PermissionDef(
        "logistics.manage",
        "Manage Logistics",
        "Logistics",
        "Manage vehicles, drivers, and route plans.",
    ),
    PermissionDef(
        "deliveries.update",
        "Update Deliveries",
        "Logistics",
        "Update pickup and delivery execution status.",
    ),
    # Finance
    PermissionDef(
        "finance.read",
        "View Finance",
        "Finance",
        "View invoices, expenses, and ledgers.",
    ),
    PermissionDef(
        "finance.manage",
        "Manage Finance",
        "Finance",
        "Create invoices, expenses, and payout drafts.",
        is_high_risk=True,
    ),
    PermissionDef(
        "payments.approve",
        "Approve Payments",
        "Finance",
        "Approve farmer payouts and financial settlements.",
        is_high_risk=True,
    ),
    # Automation & Reports (WhatsApp & Automation active in Phase 13 & 14)
    PermissionDef(
        "automation.read",
        "View Automation",
        "Automation",
        "View WhatsApp, Voice, and AI workflows.",
    ),
    PermissionDef(
        "automation.manage",
        "Manage Automation",
        "Automation",
        "Configure automation rules.",
        is_high_risk=True,
    ),
    PermissionDef(
        "reports.read",
        "View Reports",
        "Reports",
        "View operational and analytical reports.",
    ),
)


@dataclass(frozen=True)
class RoleDef:
    """Default system role definition."""

    slug: str
    name: str
    description: str
    category: str
    permissions: tuple[str, ...]


ALL_PERM_CODES = tuple(p.code for p in PERMISSION_REGISTRY)

DEFAULT_ROLES: tuple[RoleDef, ...] = (
    RoleDef(
        slug=UserRole.SUPER_ADMIN.value,
        name="Super Admin",
        description="Platform-wide administrative, security, and governance access.",
        category="platform_admin",
        permissions=ALL_PERM_CODES,
    ),
    RoleDef(
        slug=UserRole.OPERATIONS_MANAGER.value,
        name="Operations Manager",
        description="End-to-end operational oversight across procurement, inventory, and sales.",
        category="internal_staff",
        permissions=(
            "users.read",
            "farmers.read",
            "farmers.create",
            "farmers.update",
            "customers.read",
            "customers.create",
            "customers.update",
            "products.read",
            "pricing.read",
            "orders.read",
            "orders.create",
            "orders.update",
            "procurement.read",
            "procurement.manage",
            "inventory.read",
            "inventory.manage",
            "quality.inspect",
            "logistics.manage",
            "reports.read",
        ),
    ),
    RoleDef(
        slug=UserRole.PROCUREMENT_MANAGER.value,
        name="Procurement Manager",
        description="Farmer onboarding, crop availability, and farm purchase planning.",
        category="internal_staff",
        permissions=(
            "farmers.read",
            "farmers.create",
            "farmers.update",
            "products.read",
            "pricing.read",
            "procurement.read",
            "procurement.manage",
            "reports.read",
        ),
    ),
    RoleDef(
        slug=UserRole.SALES_MANAGER.value,
        name="Sales Manager",
        description="Commercial customer management, sales orders, and pricing.",
        category="internal_staff",
        permissions=(
            "customers.read",
            "customers.create",
            "customers.update",
            "products.read",
            "pricing.read",
            "pricing.manage",
            "orders.read",
            "orders.create",
            "orders.update",
            "orders.cancel",
            "reports.read",
        ),
    ),
    RoleDef(
        slug=UserRole.SALES_EXECUTIVE.value,
        name="Sales Executive",
        description="Assigned customer management and manual order creation.",
        category="internal_staff",
        permissions=("customers.read", "products.read", "orders.read", "orders.create"),
    ),
    RoleDef(
        slug=UserRole.WAREHOUSE_MANAGER.value,
        name="Warehouse Manager",
        description="Goods receiving, stock control, quality checks, and packing.",
        category="internal_staff",
        permissions=(
            "products.read",
            "inventory.read",
            "inventory.manage",
            "inventory.adjust",
            "quality.inspect",
            "orders.read",
            "procurement.read",
            "reports.read",
        ),
    ),
    RoleDef(
        slug=UserRole.WAREHOUSE_STAFF.value,
        name="Warehouse Staff",
        description="Assigned receiving, weighing, sorting, and packing tasks.",
        category="internal_staff",
        permissions=("products.read", "inventory.read", "inventory.manage"),
    ),
    RoleDef(
        slug=UserRole.QUALITY_CONTROL_OFFICER.value,
        name="Quality Control Officer",
        description="Produce quality inspection, acceptance, and rejection.",
        category="internal_staff",
        permissions=("products.read", "inventory.read", "quality.inspect", "reports.read"),
    ),
    RoleDef(
        slug=UserRole.LOGISTICS_MANAGER.value,
        name="Logistics Manager",
        description="Vehicle, driver, pickup, delivery, and route management.",
        category="internal_staff",
        permissions=(
            "logistics.manage",
            "deliveries.update",
            "orders.read",
            "procurement.read",
            "reports.read",
        ),
    ),
    RoleDef(
        slug=UserRole.ACCOUNTANT.value,
        name="Accountant",
        description="Invoices, expenses, customer/farmer payment records, and financial reports.",
        category="internal_staff",
        permissions=(
            "finance.read",
            "finance.manage",
            "orders.read",
            "procurement.read",
            "reports.read",
        ),
    ),
    RoleDef(
        slug=UserRole.SUPPORT_EXECUTIVE.value,
        name="Support Executive",
        description="Customer communication, order lookup, and complaint handling.",
        category="internal_staff",
        permissions=("customers.read", "orders.read"),
    ),
    RoleDef(
        slug=UserRole.CUSTOMER.value,
        name="Customer",
        description="Commercial buyer portal access scoped to own organization and branches.",
        category="external",
        permissions=("products.read", "orders.read", "orders.create", "finance.read"),
    ),
    RoleDef(
        slug=UserRole.FARMER.value,
        name="Farmer",
        description="Farmer portal access scoped to own procurement and payout records.",
        category="external",
        permissions=("procurement.read", "finance.read"),
    ),
    RoleDef(
        slug=UserRole.DRIVER.value,
        name="Driver",
        description="Driver portal access scoped to assigned pickup and delivery tasks.",
        category="external",
        permissions=("deliveries.update",),
    ),
)


def sync_rbac_registry(db: Session) -> None:
    """Idempotently sync permissions and default system roles into the database."""
    existing_perms = {p.code: p for p in db.scalars(select(Permission)).all()}
    for p_def in PERMISSION_REGISTRY:
        perm = existing_perms.get(p_def.code)
        if perm is None:
            perm = Permission(
                code=p_def.code,
                name=p_def.name,
                group_name=p_def.group_name,
                description=p_def.description,
                is_high_risk=p_def.is_high_risk,
                is_active_module=p_def.is_active_module,
            )
            db.add(perm)
            db.flush()
            existing_perms[p_def.code] = perm
        else:
            perm.name = p_def.name
            perm.group_name = p_def.group_name
            perm.description = p_def.description
            perm.is_high_risk = p_def.is_high_risk
            perm.is_active_module = p_def.is_active_module

    existing_roles = {r.slug: r for r in db.scalars(select(Role)).all()}
    for r_def in DEFAULT_ROLES:
        role = existing_roles.get(r_def.slug)
        is_new_role = role is None
        if role is None:
            role = Role(
                slug=r_def.slug,
                name=r_def.name,
                description=r_def.description,
                category=r_def.category,
                is_system=True,
                is_active=True,
            )
            db.add(role)
            db.flush()
            existing_roles[r_def.slug] = role

        # Always keep Super Admin synced with all permissions; seed other system roles on creation
        if is_new_role or r_def.slug == UserRole.SUPER_ADMIN.value:
            current_perm_ids = set(
                db.scalars(
                    select(RolePermission.permission_id).where(RolePermission.role_id == role.id)
                ).all()
            )
            for code in r_def.permissions:
                perm_obj = existing_perms.get(code)
                if perm_obj and perm_obj.id not in current_perm_ids:
                    db.add(RolePermission(role_id=role.id, permission_id=perm_obj.id))
    db.flush()
