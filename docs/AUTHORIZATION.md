# Authorization & Object-Level Access Control — ASL FarmLink

## Two-Layer Authorization Model

1. **Role-Based Access Control (RBAC):**
   - Permissions live in `permissions` (`<module>.<action>`).
   - Roles (`roles`) group permissions; both system-defined and custom roles are supported.
   - Users receive effective permissions via `user_roles` (`UserRoleAssignment`).
   - Backend enforcement uses `require_permissions("...")` in `app/dependencies/auth.py`.

2. **Object-Level Data Authorization (Scopes):**
   - `user_access_scopes` binds users to specific `scope_type` + `scope_id` pairs (`company`, `branch`, `warehouse`, `region`, `customer_org`, `customer_branch`, `farmer_profile`, `assigned_delivery`, `assigned_task`).
   - Future business modules must enforce `AuthorizationPolicyService` (`app/services/authorization_service.py`) before returning or mutating any entity.
   - Example: `AuthorizationPolicyService.assert_can_access_customer(actor, customer_org_id)` prevents IDOR/BOLA across organizations.

## Privilege Escalation Protections

- External users (`customer`, `farmer`, `driver`) cannot be assigned `internal_staff` or `platform_admin` roles.
- Non-Super-Admin users cannot assign `super_admin` or delegate permissions they do not hold.
- The last active `super_admin` cannot be suspended, deactivated, or stripped of the `super_admin` role.
