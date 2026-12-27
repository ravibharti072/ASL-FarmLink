# Role & Permission Matrix — ASL FarmLink

Defined in `backend/app/core/permissions.py` and synced idempotently via `python -m app.cli sync-rbac`.

## Default System Roles

| Role Slug | Category | Scope / Responsibility |
| --- | --- | --- |
| `super_admin` | `platform_admin` | All platform permissions; mandatory TOTP MFA |
| `operations_manager` | `internal_staff` | Farmers, customers, orders, procurement, inventory, QC, logistics, reports |
| `procurement_manager` | `internal_staff` | Farmers, crop availability, procurement planning (approvals explicit) |
| `sales_manager` | `internal_staff` | Customers, sales orders, pricing proposals, sales reports |
| `sales_executive` | `internal_staff` | Assigned customers, manual order creation |
| `warehouse_manager` | `internal_staff` | Receiving, stock management, adjustments, QC, packing |
| `warehouse_staff` | `internal_staff` | Assigned receiving, weighing, sorting, packing |
| `quality_control_officer` | `internal_staff` | Produce quality inspection and acceptance/rejection |
| `logistics_manager` | `internal_staff` | Vehicles, drivers, pickup/delivery planning, routes |
| `accountant` | `internal_staff` | Invoices, expenses, payment records (`payments.approve` is separate) |
| `support_executive` | `internal_staff` | Customer communication and order lookup |
| `customer` | `external` | Own organization/branch orders, products, invoices |
| `farmer` | `external` | Own procurement orders and payout history |
| `driver` | `external` | Assigned pickup and delivery status updates |
