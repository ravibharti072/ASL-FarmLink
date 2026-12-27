"""End-to-end tests for packaging materials, holder ledger, and default_packing_mode."""

from app.core.permissions import sync_rbac_registry
from app.core.security import hash_password
from app.models.farmer import Farmer
from app.models.identity import AccountCategory, AccountStatus, User, UserProfile
from app.models.rbac import Permission, Role, RolePermission, ScopeType
from app.repositories.rbac_repo import RoleRepository, ScopeRepository
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session


def _login_ops_admin(client: TestClient, db: Session, email: str) -> str:
    sync_rbac_registry(db)
    user = User(
        full_name="Packaging Admin",
        email=email,
        account_category=AccountCategory.INTERNAL_STAFF.value,
        status=AccountStatus.ACTIVE.value,
        email_verified=True,
        is_mfa_enforced=False,
        password_hash=hash_password("StrongPkg#2026"),
    )
    db.add(user)
    db.flush()
    db.add(UserProfile(user_id=user.id, designation="Warehouse Lead"))
    role = db.scalar(select(Role).where(Role.slug == "pkg_ops_role"))
    if role is None:
        role = Role(
            slug="pkg_ops_role",
            name="Packaging Ops Role",
            description="Test role for packaging and settings.",
            category="internal_staff",
            is_system=False,
            is_active=True,
        )
        db.add(role)
        db.flush()
        for code in (
            "inventory.read",
            "inventory.manage",
            "inventory.adjust",
            "settings.manage",
        ):
            perm = db.scalar(select(Permission).where(Permission.code == code))
            assert perm is not None
            db.add(RolePermission(role_id=role.id, permission_id=perm.id))
        db.flush()
    RoleRepository(db).replace_user_roles(user.id, [role.id], assigned_by=None)
    ScopeRepository(db).replace_user_scopes(
        user.id, [(ScopeType.COMPANY.value, "*")], created_by=None
    )
    db.commit()

    res = client.post(
        "/api/v1/auth/login",
        json={"identifier": email, "password": "StrongPkg#2026"},
    )
    assert res.status_code == 200
    return res.cookies["asl_csrf_token"]


def test_packaging_material_lifecycle_and_holder_ledger(
    client: TestClient, db_session: Session
) -> None:
    csrf = _login_ops_admin(client, db_session, "pkg.admin@aslfarm.test")
    headers = {"X-CSRF-Token": csrf}

    farmer = Farmer(
        farmer_code="FRM-91001",
        full_name="Ramesh Patel",
        mobile_number="9876500111",
        village="Barabanki",
        district="Barabanki",
        pickup_address="Village Road, Barabanki",
    )
    db_session.add(farmer)
    db_session.commit()

    # 1. Create returnable crate
    create_res = client.post(
        "/api/v1/packaging/materials",
        headers=headers,
        json={
            "name": "10kg Plastic Crate",
            "hindi_name": "10 किलो प्लास्टिक क्रेट",
            "material_type": "returnable",
            "unit": "piece",
            "reorder_level": "10.000",
            "unit_cost": "250.00",
            "default_capacity_qty": "10.000",
            "capacity_unit": "kg",
        },
    )
    assert create_res.status_code == 201
    crate = create_res.json()
    assert crate["material_code"].startswith("PKG-")
    assert crate["stock_on_hand"] == "0.000"

    # Duplicate name blocked
    dup_res = client.post(
        "/api/v1/packaging/materials",
        headers=headers,
        json={
            "name": "10kg Plastic Crate",
            "hindi_name": "क्रेट",
            "material_type": "returnable",
            "unit": "piece",
        },
    )
    assert dup_res.status_code == 409

    # 2. Purchase 50 crates into warehouse
    buy_res = client.post(
        "/api/v1/packaging/movements",
        headers=headers,
        json={
            "material_id": crate["id"],
            "movement_type": "purchase_in",
            "quantity": "50.000",
            "reason": "Initial crate purchase",
        },
    )
    assert buy_res.status_code == 201
    assert buy_res.json()["to_holder_type"] == "warehouse"

    # 3. Issue 20 crates to farmer
    issue_res = client.post(
        "/api/v1/packaging/movements",
        headers=headers,
        json={
            "material_id": crate["id"],
            "movement_type": "issue",
            "quantity": "20.000",
            "holder_type": "farmer",
            "holder_id": str(farmer.id),
            "reference_type": "po",
            "reference_id": "PO-00010",
            "reason": "Sent for morning tomato packing",
        },
    )
    assert issue_res.status_code == 201
    assert issue_res.json()["to_holder_type"] == "farmer"

    # Over-issuing blocked
    over_issue = client.post(
        "/api/v1/packaging/movements",
        headers=headers,
        json={
            "material_id": crate["id"],
            "movement_type": "issue",
            "quantity": "100.000",
            "holder_type": "farmer",
            "holder_id": str(farmer.id),
        },
    )
    assert over_issue.status_code == 400

    # Verify holder balance = 20 with farmer, 30 in warehouse
    balances = client.get("/api/v1/packaging/balances").json()
    assert len(balances) == 1
    assert balances[0]["holder_name"] == "Ramesh Patel"
    assert balances[0]["quantity_held"] == "20.000"

    # 4. Return 12 crates from farmer to warehouse
    ret_res = client.post(
        "/api/v1/packaging/movements",
        headers=headers,
        json={
            "material_id": crate["id"],
            "movement_type": "return",
            "quantity": "12.000",
            "holder_type": "farmer",
            "holder_id": str(farmer.id),
            "reason": "Collected packed crates",
        },
    )
    assert ret_res.status_code == 201

    # 5. Mark 2 crates lost by farmer
    lost_res = client.post(
        "/api/v1/packaging/movements",
        headers=headers,
        json={
            "material_id": crate["id"],
            "movement_type": "lost",
            "quantity": "2.000",
            "holder_type": "farmer",
            "holder_id": str(farmer.id),
            "reason": "Missing at pickup",
        },
    )
    assert lost_res.status_code == 201

    # Summary: warehouse = 50 - 20 + 12 = 42, farmer = 20 - 12 - 2 = 6
    summary = client.get("/api/v1/packaging/summary").json()
    assert summary["warehouse_total_units"] == "42.000"
    assert summary["held_by_farmers_units"] == "6.000"
    assert summary["total_materials"] == 1

    # Over-returning blocked (only 6 left)
    over_ret = client.post(
        "/api/v1/packaging/movements",
        headers=headers,
        json={
            "material_id": crate["id"],
            "movement_type": "return",
            "quantity": "10.000",
            "holder_type": "farmer",
            "holder_id": str(farmer.id),
        },
    )
    assert over_ret.status_code == 400


def test_company_settings_default_packing_mode(
    client: TestClient, db_session: Session
) -> None:
    csrf = _login_ops_admin(client, db_session, "mode.admin@aslfarm.test")
    headers = {"X-CSRF-Token": csrf}

    get_res = client.get("/api/v1/settings/company")
    assert get_res.status_code == 200
    data = get_res.json()
    assert data["default_packing_mode"] == "farm"

    put_res = client.put(
        "/api/v1/settings/company",
        headers=headers,
        json={
            "company_name": data["company_name"],
            "currency": "INR",
            "timezone": "Asia/Kolkata",
            "order_cutoff_time": "20:00",
            "minimum_order_value": "500.00",
            "default_packing_mode": "central_store",
        },
    )
    assert put_res.status_code == 200
    assert put_res.json()["default_packing_mode"] == "central_store"
