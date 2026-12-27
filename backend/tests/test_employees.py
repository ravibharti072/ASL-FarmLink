"""Tests for Employee master module, linking existing Super Admin, and mandatory guards."""

from app.core.permissions import sync_rbac_registry
from app.core.security import hash_password
from app.models.identity import AccountCategory, AccountStatus, User, UserProfile
from app.models.rbac import Role, ScopeType
from app.repositories.rbac_repo import RoleRepository, ScopeRepository
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session


def _login_super_admin(client: TestClient, db: Session, email: str) -> tuple[User, str]:
    sync_rbac_registry(db)
    user = User(
        full_name="Existing Partner Admin",
        email=email,
        account_category=AccountCategory.PLATFORM_ADMIN.value,
        status=AccountStatus.ACTIVE.value,
        email_verified=True,
        is_mfa_enforced=False,
        password_hash=hash_password("StrongPartner#2026"),
    )
    db.add(user)
    db.flush()
    db.add(UserProfile(user_id=user.id, designation="Founder"))
    role = db.scalar(select(Role).where(Role.slug == "super_admin"))
    assert role is not None
    RoleRepository(db).replace_user_roles(user.id, [role.id], assigned_by=None)
    ScopeRepository(db).replace_user_scopes(
        user.id, [(ScopeType.COMPANY.value, "*")], created_by=None
    )
    db.commit()

    from app.models.session import UserSession

    res = client.post(
        "/api/v1/auth/login",
        json={"identifier": email, "password": "StrongPartner#2026"},
    )
    assert res.status_code == 200
    for sess in db.scalars(select(UserSession).where(UserSession.user_id == user.id)).all():
        sess.mfa_verified = True
    db.commit()
    return user, res.cookies["asl_csrf_token"]


def test_employee_master_link_existing_super_admin_and_create_guards(
    client: TestClient, db_session: Session
) -> None:
    sa_user, csrf = _login_super_admin(client, db_session, "partner1@aslfarm.test")
    headers = {"X-CSRF-Token": csrf}

    staff_role = db_session.scalar(select(Role).where(Role.slug == "operations_manager"))
    assert staff_role is not None
    sa_role = db_session.scalar(select(Role).where(Role.slug == "super_admin"))
    assert sa_role is not None

    # 1. Direct staff/customer/farmer creation without master link is blocked
    direct_staff = client.post(
        "/api/v1/users",
        headers=headers,
        json={
            "full_name": "Orphan Staff",
            "email": "orphan@aslfarm.test",
            "password": "StrongUser#2026",
            "account_category": "internal_staff",
            "role_ids": [str(staff_role.id)],
        },
    )
    assert direct_staff.status_code == 400
    assert direct_staff.json()["error"]["code"] == "EMPLOYEE_PROFILE_REQUIRED"

    # 2. Add Partner #1 and link the ALREADY-CREATED Super Admin (zero data loss)
    p1_res = client.post(
        "/api/v1/employees",
        headers=headers,
        json={
            "full_name": "Partner One",
            "mobile_number": "+919876500001",
            "email": "partner1@aslfarm.test",
            "employee_type": "partner",
            "designation": "Co-Founder",
        },
    )
    assert p1_res.status_code == 201
    p1 = p1_res.json()
    assert p1["employee_code"].startswith("EMP-")

    unlinked = client.get("/api/v1/employees/unlinked-users").json()
    assert any(u["id"] == str(sa_user.id) for u in unlinked)

    link_res = client.post(
        f"/api/v1/employees/{p1['id']}/link-user",
        headers=headers,
        json={"user_id": str(sa_user.id)},
    )
    assert link_res.status_code == 200
    assert link_res.json()["linked_user_id"] == str(sa_user.id)

    # 3. Staff employee CANNOT be used to create a Super Admin
    s1_res = client.post(
        "/api/v1/employees",
        headers=headers,
        json={
            "full_name": "Hired Ops",
            "mobile_number": "+919876500002",
            "email": "ops@aslfarm.test",
            "employee_type": "staff",
        },
    )
    s1_id = s1_res.json()["id"]
    bad_sa = client.post(
        "/api/v1/users",
        headers=headers,
        json={
            "full_name": "Hired Ops",
            "email": "ops@aslfarm.test",
            "password": "StrongUser#2026",
            "account_category": "platform_admin",
            "role_ids": [str(sa_role.id)],
            "linked_employee_id": s1_id,
        },
    )
    assert bad_sa.status_code == 400
    assert bad_sa.json()["error"]["code"] == "PARTNER_EMPLOYEE_REQUIRED"

    # 4. Creating staff user WITH linked_employee_id succeeds and marks employee linked
    ok_staff = client.post(
        "/api/v1/users",
        headers=headers,
        json={
            "full_name": "Hired Ops",
            "email": "ops@aslfarm.test",
            "password": "StrongUser#2026",
            "account_category": "internal_staff",
            "role_ids": [str(staff_role.id)],
            "linked_employee_id": s1_id,
        },
    )
    assert ok_staff.status_code == 201
    summary = client.get("/api/v1/employees/summary").json()
    assert summary["partners"] == 1
    assert summary["staff"] == 1
    assert summary["unlinked"] == 0
