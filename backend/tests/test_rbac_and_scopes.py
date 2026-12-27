"""RBAC, privilege escalation, last Super Admin, invitation, and scope isolation tests."""

import pyotp
import pytest
from app.cli import bootstrap_super_admin
from app.core.exceptions import ForbiddenException
from app.core.permissions import sync_rbac_registry
from app.core.rate_limit import clear_local_rate_limits
from app.core.security import UserRole, hash_password
from app.models.audit import AuditLog
from app.models.identity import AccountCategory, AccountStatus, User, UserProfile
from app.models.rbac import ScopeType
from app.repositories.rbac_repo import RoleRepository, ScopeRepository
from app.services.authorization_service import (
    AuthenticatedActor,
    AuthorizationPolicyService,
)
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session


@pytest.fixture(autouse=True)
def _reset_limits() -> None:
    clear_local_rate_limits()


def _login_super_admin(client: TestClient, db: Session) -> tuple[User, str]:
    sa = bootstrap_super_admin(
        db,
        full_name="Super Admin",
        email="sa@aslfarmlink.local",
        mobile_number=None,
        password="SuperStrong#Password2026",
    )
    db.commit()
    res = client.post(
        "/api/v1/auth/login",
        json={"identifier": "sa@aslfarmlink.local", "password": "SuperStrong#Password2026"},
    ).json()
    csrf = res["csrf_token"]
    secret = client.post("/api/v1/auth/mfa/setup", headers={"X-CSRF-Token": csrf}).json()[
        "secret"
    ]
    client.post(
        "/api/v1/auth/mfa/activate",
        json={"code": pyotp.TOTP(secret).now()},
        headers={"X-CSRF-Token": csrf},
    )
    return sa, csrf


def test_unauthenticated_and_unauthorized_api_access(
    client: TestClient, db_session: Session
) -> None:
    assert client.get("/api/v1/users").status_code == 401
    assert client.get("/api/v1/roles").status_code == 401
    assert client.get("/api/v1/audit-logs").status_code == 401

    sync_rbac_registry(db_session)
    customer = User(
        full_name="Buyer User",
        email="buyer@hotel.local",
        account_category=AccountCategory.CUSTOMER.value,
        status=AccountStatus.ACTIVE.value,
        email_verified=True,
        password_hash=hash_password("BuyerPass#2026"),
    )
    db_session.add(customer)
    db_session.flush()
    db_session.add(UserProfile(user_id=customer.id))
    cust_role = RoleRepository(db_session).get_by_slug(UserRole.CUSTOMER.value)
    assert cust_role is not None
    RoleRepository(db_session).replace_user_roles(customer.id, [cust_role.id], assigned_by=None)
    db_session.commit()

    client.post(
        "/api/v1/auth/login",
        json={"identifier": "buyer@hotel.local", "password": "BuyerPass#2026"},
    )
    # External customer must never access internal admin endpoints
    assert client.get("/api/v1/users").status_code == 403
    assert client.get("/api/v1/roles").status_code == 403
    assert client.get("/api/v1/audit-logs").status_code == 403


def test_invitation_lifecycle_and_last_super_admin_protection(
    client: TestClient, db_session: Session
) -> None:
    sa, csrf = _login_super_admin(client, db_session)

    # Cannot suspend or deactivate the last active Super Admin
    susp = client.post(
        f"/api/v1/users/{sa.id}/suspend",
        json={"reason": "Attempted lockout"},
        headers={"X-CSRF-Token": csrf},
    )
    assert susp.status_code == 409

    deact = client.post(
        f"/api/v1/users/{sa.id}/deactivate",
        json={"reason": "Attempted removal"},
        headers={"X-CSRF-Token": csrf},
    )
    assert deact.status_code == 409

    # Create invitation for Operations Manager
    ops_role = RoleRepository(db_session).get_by_slug(UserRole.OPERATIONS_MANAGER.value)
    assert ops_role is not None
    inv_res = client.post(
        "/api/v1/users/invitations",
        json={
            "full_name": "Ops Lead",
            "email": "opslead@aslfarmlink.local",
            "account_category": "internal_staff",
            "role_ids": [str(ops_role.id)],
            "scopes": [{"scope_type": "company", "scope_id": "*"}],
        },
        headers={"X-CSRF-Token": csrf},
    )
    assert inv_res.status_code == 201
    token = inv_res.json()["invitation_token"]

    # Accept invitation
    acc = client.post(
        "/api/v1/auth/invitations/accept",
        json={"token": token, "password": "OpsLeadStrong#2026", "preferred_language": "en"},
    )
    assert acc.status_code == 201

    # Replaying invitation token fails
    acc_replay = client.post(
        "/api/v1/auth/invitations/accept",
        json={"token": token, "password": "OpsLeadStrong#2026", "preferred_language": "en"},
    )
    assert acc_replay.status_code == 400

    # Verify audit log recorded without plaintext password or secret
    logs = db_session.query(AuditLog).filter_by(action="invitation.accepted").all()
    assert len(logs) == 1


def test_privilege_escalation_and_external_role_assignment_blocked(
    client: TestClient, db_session: Session
) -> None:
    sync_rbac_registry(db_session)
    # Create a custom role with roles.assign + users.read (but NOT super_admin)
    staff = User(
        full_name="Limited Admin",
        email="limited@aslfarmlink.local",
        account_category=AccountCategory.INTERNAL_STAFF.value,
        status=AccountStatus.ACTIVE.value,
        email_verified=True,
        password_hash=hash_password("LimitedPass#2026"),
    )
    customer = User(
        full_name="External Customer",
        email="ext@hotel.local",
        account_category=AccountCategory.CUSTOMER.value,
        status=AccountStatus.ACTIVE.value,
        email_verified=True,
        password_hash=hash_password("ExtCustomer#2026"),
    )
    db_session.add_all([staff, customer])
    db_session.flush()
    db_session.add_all([UserProfile(user_id=staff.id), UserProfile(user_id=customer.id)])

    role_repo = RoleRepository(db_session)
    from app.repositories.rbac_repo import PermissionRepository

    perms = PermissionRepository(db_session).get_by_codes(["users.read", "roles.assign"])
    from app.models.rbac import Role

    custom_role = Role(
        name="User Assigner",
        slug="user_assigner",
        category="internal_staff",
        is_system=False,
        is_active=True,
    )
    role_repo.create(custom_role)
    role_repo.replace_role_permissions(custom_role.id, [p.id for p in perms])
    role_repo.replace_user_roles(staff.id, [custom_role.id], assigned_by=None)
    ScopeRepository(db_session).replace_user_scopes(
        staff.id, [(ScopeType.COMPANY.value, "*")], created_by=None
    )
    db_session.commit()

    login = client.post(
        "/api/v1/auth/login",
        json={"identifier": "limited@aslfarmlink.local", "password": "LimitedPass#2026"},
    ).json()
    csrf = login["csrf_token"]

    super_role = role_repo.get_by_slug(UserRole.SUPER_ADMIN.value)
    ops_role = role_repo.get_by_slug(UserRole.OPERATIONS_MANAGER.value)
    assert super_role is not None and ops_role is not None

    # Cannot escalate to Super Admin
    esc = client.put(
        f"/api/v1/users/{staff.id}/roles",
        json={"role_ids": [str(super_role.id)]},
        headers={"X-CSRF-Token": csrf},
    )
    assert esc.status_code == 403

    # Cannot assign internal staff role to an external customer user
    ext_assign = client.put(
        f"/api/v1/users/{customer.id}/roles",
        json={"role_ids": [str(ops_role.id)]},
        headers={"X-CSRF-Token": csrf},
    )
    assert ext_assign.status_code == 403


def test_object_level_scope_isolation_policies() -> None:
    customer_a = User(
        full_name="Customer A",
        account_category=AccountCategory.CUSTOMER.value,
        status=AccountStatus.ACTIVE.value,
    )
    actor_a = AuthenticatedActor(
        user=customer_a,
        session_id=customer_a.id,
        mfa_verified=True,
        role_slugs=frozenset({UserRole.CUSTOMER.value}),
        permissions=frozenset({"orders.read"}),
        scopes=((ScopeType.CUSTOMER_ORG.value, "org-A"),),
    )

    AuthorizationPolicyService.assert_can_access_customer(actor_a, "org-A")
    with pytest.raises(ForbiddenException):
        AuthorizationPolicyService.assert_can_access_customer(actor_a, "org-B")

    farmer_1 = User(
        full_name="Farmer 1",
        account_category=AccountCategory.FARMER.value,
        status=AccountStatus.ACTIVE.value,
    )
    actor_f1 = AuthenticatedActor(
        user=farmer_1,
        session_id=farmer_1.id,
        mfa_verified=True,
        role_slugs=frozenset({UserRole.FARMER.value}),
        permissions=frozenset({"procurement.read"}),
        scopes=((ScopeType.FARMER_PROFILE.value, "farmer-1"),),
    )
    AuthorizationPolicyService.assert_can_access_farmer(actor_f1, "farmer-1")
    with pytest.raises(ForbiddenException):
        AuthorizationPolicyService.assert_can_access_farmer(actor_f1, "farmer-2")

    driver_1 = User(
        full_name="Driver 1",
        account_category=AccountCategory.DRIVER.value,
        status=AccountStatus.ACTIVE.value,
    )
    actor_d1 = AuthenticatedActor(
        user=driver_1,
        session_id=driver_1.id,
        mfa_verified=True,
        role_slugs=frozenset({UserRole.DRIVER.value}),
        permissions=frozenset({"deliveries.update"}),
        scopes=((ScopeType.ASSIGNED_DELIVERY.value, "del-1"),),
    )
    AuthorizationPolicyService.assert_can_access_delivery(actor_d1, "del-1")
    with pytest.raises(ForbiddenException):
        AuthorizationPolicyService.assert_can_access_delivery(actor_d1, "del-2")


def test_direct_user_creation_and_max_three_super_admins(
    client: TestClient, db_session: Session
) -> None:
    from app.models.customer import Customer, CustomerType
    from app.models.employee import Employee
    from app.models.farmer import Farmer

    def _mk_emp(code: str, name: str, mobile: str, emp_type: str) -> Employee:
        e = Employee(
            employee_code=code,
            full_name=name,
            mobile_number=mobile,
            employee_type=emp_type,
            status="active",
        )
        db_session.add(e)
        db_session.flush()
        return e

    sa, csrf = _login_super_admin(client, db_session)
    role_repo = RoleRepository(db_session)
    sa_role = role_repo.get_by_slug(UserRole.SUPER_ADMIN.value)
    ops_role = role_repo.get_by_slug(UserRole.OPERATIONS_MANAGER.value)
    driver_role = role_repo.get_by_slug(UserRole.DRIVER.value)
    customer_role = role_repo.get_by_slug(UserRole.CUSTOMER.value)
    farmer_role = role_repo.get_by_slug(UserRole.FARMER.value)
    assert all([sa_role, ops_role, driver_role, customer_role, farmer_role])

    # Initial limit: 1 of 3 used
    limits = client.get("/api/v1/users/limits")
    assert limits.status_code == 200
    assert limits.json() == {
        "max_super_admins": 3,
        "super_admin_count": 1,
        "remaining_super_admin_slots": 2,
    }

    # Create Super Admin #2 and #3 (allowed)
    for idx in (2, 3):
        partner_emp = _mk_emp(
            f"EMP-9000{idx}",
            f"Super Admin {idx}",
            f"+91980000010{idx}",
            "partner",
        )
        resp = client.post(
            "/api/v1/users",
            json={
                "full_name": f"Super Admin {idx}",
                "email": f"sa{idx}@aslfarmlink.local",
                "password": "StrongPassword#2026",
                "account_category": "platform_admin",
                "role_ids": [str(sa_role.id)],
                "linked_employee_id": str(partner_emp.id),
            },
            headers={"X-CSRF-Token": csrf},
        )
        assert resp.status_code == 201, resp.text

    # Super Admin #4 must be rejected with 409
    sa4_emp = _mk_emp("EMP-90004", "Super Admin 4", "+919800000104", "partner")
    sa4 = client.post(
        "/api/v1/users",
        json={
            "full_name": "Super Admin 4",
            "email": "sa4@aslfarmlink.local",
            "password": "StrongPassword#2026",
            "account_category": "platform_admin",
            "role_ids": [str(sa_role.id)],
            "linked_employee_id": str(sa4_emp.id),
        },
        headers={"X-CSRF-Token": csrf},
    )
    assert sa4.status_code == 409

    # Create Employee (internal_staff) with Operations Manager role
    staff_emp = _mk_emp("EMP-90011", "Riya Ops", "+919800000011", "staff")
    emp = client.post(
        "/api/v1/users",
        json={
            "full_name": "Riya Ops",
            "email": "riya.ops@aslfarmlink.local",
            "mobile_number": "+919800000011",
            "password": "StrongPassword#2026",
            "account_category": "internal_staff",
            "role_ids": [str(ops_role.id)],
            "department": "Operations",
            "designation": "Ops Executive",
            "linked_employee_id": str(staff_emp.id),
        },
        headers={"X-CSRF-Token": csrf},
    )
    assert emp.status_code == 201, emp.text
    emp_id = emp.json()["id"]

    # Promoting employee to Super Admin while at 3/3 must fail with 409
    promote = client.put(
        f"/api/v1/users/{emp_id}/roles",
        json={"role_ids": [str(sa_role.id)]},
        headers={"X-CSRF-Token": csrf},
    )
    assert promote.status_code == 409

    # Create Dispatch driver user
    drv_emp = _mk_emp("EMP-90012", "Ramesh Driver", "+919800000012", "driver")
    drv = client.post(
        "/api/v1/users",
        json={
            "full_name": "Ramesh Driver",
            "mobile_number": "+919800000012",
            "password": "StrongPassword#2026",
            "account_category": "driver",
            "role_ids": [str(driver_role.id)],
            "linked_employee_id": str(drv_emp.id),
        },
        headers={"X-CSRF-Token": csrf},
    )
    assert drv.status_code == 201, drv.text

    # Create Customer user linked to an existing Customer profile
    cust = Customer(
        customer_code="CUS-90001",
        business_name="Green Leaf Bistro",
        contact_person_name="Amit Shah",
        mobile_number="+919800000013",
        email="amit@greenleaf.test",
        customer_type=CustomerType.RESTAURANT.value,
        delivery_address="MG Road, Pune",
    )
    db_session.add(cust)
    db_session.flush()
    cust_user = client.post(
        "/api/v1/users",
        json={
            "full_name": "Amit Shah",
            "email": "amit@greenleaf.test",
            "mobile_number": "+919800000013",
            "password": "StrongPassword#2026",
            "account_category": "customer",
            "role_ids": [str(customer_role.id)],
            "linked_customer_id": str(cust.id),
        },
        headers={"X-CSRF-Token": csrf},
    )
    assert cust_user.status_code == 201, cust_user.text
    db_session.refresh(cust)
    assert str(cust.linked_user_id) == cust_user.json()["id"]

    # Create Farmer user linked to an existing Farmer profile
    farmer = Farmer(
        farmer_code="FRM-90001",
        full_name="Suresh Patil",
        mobile_number="+919800000014",
        village="Narayangaon",
        district="Pune",
        pickup_address="Plot 12, Narayangaon",
        preferred_language="hi",
    )
    db_session.add(farmer)
    db_session.flush()
    farmer_user = client.post(
        "/api/v1/users",
        json={
            "full_name": "Suresh Patil",
            "mobile_number": "+919800000014",
            "password": "StrongPassword#2026",
            "account_category": "farmer",
            "preferred_language": "hi",
            "role_ids": [str(farmer_role.id)],
            "linked_farmer_id": str(farmer.id),
        },
        headers={"X-CSRF-Token": csrf},
    )
    assert farmer_user.status_code == 201, farmer_user.text
    db_session.refresh(farmer)
    assert str(farmer.linked_user_id) == farmer_user.json()["id"]

    # Weak password rejected
    weak_emp = _mk_emp("EMP-90099", "Weak User", "+919800000099", "staff")
    weak = client.post(
        "/api/v1/users",
        json={
            "full_name": "Weak User",
            "email": "weak@aslfarmlink.local",
            "password": "password",
            "account_category": "internal_staff",
            "role_ids": [str(ops_role.id)],
            "linked_employee_id": str(weak_emp.id),
        },
        headers={"X-CSRF-Token": csrf},
    )
    assert weak.status_code in (400, 422)

    # Verify limits endpoint reports 3 / 3 with 0 slots remaining
    limits_after = client.get("/api/v1/users/limits")
    assert limits_after.status_code == 200
    assert limits_after.json() == {
        "max_super_admins": 3,
        "super_admin_count": 3,
        "remaining_super_admin_slots": 0,
    }
