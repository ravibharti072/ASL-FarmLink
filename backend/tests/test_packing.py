"""End-to-end tests for unified farm and central-store packing tasks."""

from datetime import date
from decimal import Decimal

from app.core.permissions import sync_rbac_registry
from app.core.security import hash_password
from app.models.customer import Customer
from app.models.farmer import Farmer
from app.models.identity import AccountCategory, AccountStatus, User, UserProfile
from app.models.order import Order, OrderStatus, PaymentStatus
from app.models.product import Product, ProductCategory
from app.models.rbac import Permission, Role, RolePermission, ScopeType
from app.repositories.rbac_repo import RoleRepository, ScopeRepository
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session


def _login_packing_admin(client: TestClient, db: Session, email: str) -> str:
    sync_rbac_registry(db)
    user = User(
        full_name="Packing Admin",
        email=email,
        account_category=AccountCategory.INTERNAL_STAFF.value,
        status=AccountStatus.ACTIVE.value,
        email_verified=True,
        is_mfa_enforced=False,
        password_hash=hash_password("StrongPack#2026"),
    )
    db.add(user)
    db.flush()
    db.add(UserProfile(user_id=user.id, designation="Ops Manager"))
    role = db.scalar(select(Role).where(Role.slug == "packing_ops_role"))
    if role is None:
        role = Role(
            slug="packing_ops_role",
            name="Packing Ops Role",
            description="Test role for packing tasks and packaging.",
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
        json={"identifier": email, "password": "StrongPack#2026"},
    )
    assert res.status_code == 200
    return res.cookies["asl_csrf_token"]


def test_farm_and_central_store_packing_task_workflows(
    client: TestClient, db_session: Session
) -> None:
    csrf = _login_packing_admin(client, db_session, "pack.admin@aslfarm.test")
    headers = {"X-CSRF-Token": csrf}

    # Seed master records
    cat = ProductCategory(name="VegPack", slug="veg-pack")
    db_session.add(cat)
    db_session.flush()
    tomato = Product(
        product_code="PRD-92001",
        name="Tomato Pack",
        hindi_name="टमाटर",
        category_id=cat.id,
        base_unit="kg",
    )
    farmer = Farmer(
        farmer_code="FRM-92001",
        full_name="Suresh Yadav",
        mobile_number="9876599111",
        village="Unnao",
        district="Unnao",
        pickup_address="Unnao Farm",
    )
    customer = Customer(
        customer_code="CUS-92001",
        business_name="Hotel Taj",
        contact_person_name="Manager",
        mobile_number="9876599222",
        customer_type="hotel",
        delivery_address="Gomti Nagar, Lucknow",
    )
    db_session.add_all([tomato, farmer, customer])
    db_session.flush()
    order_farm = Order(
        order_number="ORD-92001",
        customer_id=customer.id,
        status=OrderStatus.CONFIRMED.value,
        payment_status=PaymentStatus.UNPAID.value,
        subtotal_amount=Decimal("500.00"),
        total_amount=Decimal("500.00"),
        requested_delivery_date=date(2026, 12, 27),
        delivery_address="Gomti Nagar, Lucknow",
        payment_method="bank_transfer",
    )
    order_store = Order(
        order_number="ORD-92002",
        customer_id=customer.id,
        status=OrderStatus.CONFIRMED.value,
        payment_status=PaymentStatus.UNPAID.value,
        subtotal_amount=Decimal("300.00"),
        total_amount=Decimal("300.00"),
        requested_delivery_date=date(2026, 12, 27),
        delivery_address="Gomti Nagar, Lucknow",
        payment_method="bank_transfer",
    )
    db_session.add_all([order_farm, order_store])
    db_session.commit()

    # Seed consumable box material with 20 stock
    box_res = client.post(
        "/api/v1/packaging/materials",
        headers=headers,
        json={
            "name": "5kg Carton Box",
            "hindi_name": "5 किलो कार्टन बॉक्स",
            "material_type": "consumable",
            "unit": "piece",
            "unit_cost": "15.00",
        },
    )
    assert box_res.status_code == 201
    box_id = box_res.json()["id"]
    buy_res = client.post(
        "/api/v1/packaging/movements",
        headers=headers,
        json={
            "material_id": box_id,
            "movement_type": "purchase_in",
            "quantity": "20.000",
        },
    )
    assert buy_res.status_code == 201

    # --- FLOW 1: FARM MODE (today) ---
    missing_farmer = client.post(
        "/api/v1/packing/tasks",
        headers=headers,
        json={
            "packing_location_type": "farm",
            "items": [
                {
                    "product_id": str(tomato.id),
                    "target_quantity": "20.000",
                    "pack_count": 4,
                }
            ],
        },
    )
    assert missing_farmer.status_code == 400

    farm_task_res = client.post(
        "/api/v1/packing/tasks",
        headers=headers,
        json={
            "packing_location_type": "farm",
            "farmer_id": str(farmer.id),
            "order_id": str(order_farm.id),
            "scheduled_date": "2026-12-27",
            "items": [
                {
                    "product_id": str(tomato.id),
                    "packaging_material_id": box_id,
                    "target_quantity": "20.000",
                    "pack_count": 4,
                    "weight_per_pack": "5.000",
                    "pack_label": "ORD-92001 / Hotel Taj",
                }
            ],
        },
    )
    assert farm_task_res.status_code == 201
    farm_task = farm_task_res.json()
    assert farm_task["task_code"].startswith("PCK-")
    assert farm_task["items"][0]["expected_material_qty"] == "4.000"

    # Issue materials -> auto-issues 4 boxes from warehouse (20->16) to farmer (0->4)
    issue_res = client.post(
        f"/api/v1/packing/tasks/{farm_task['id']}/issue-materials",
        headers=headers,
    )
    assert issue_res.status_code == 200
    assert issue_res.json()["status"] == "materials_issued"

    pkg_sum = client.get("/api/v1/packaging/summary").json()
    assert pkg_sum["warehouse_total_units"] == "16.000"
    assert pkg_sum["held_by_farmers_units"] == "4.000"

    # Mark packed -> auto-consumes 4 consumable boxes from farmer (4->0), order moves to 'packed'
    packed_res = client.post(
        f"/api/v1/packing/tasks/{farm_task['id']}/transition",
        headers=headers,
        json={"to_status": "packed"},
    )
    assert packed_res.status_code == 200
    assert packed_res.json()["status"] == "packed"

    pkg_sum_after = client.get("/api/v1/packaging/summary").json()
    assert pkg_sum_after["held_by_farmers_units"] == "0.000"
    db_session.refresh(order_farm)
    assert order_farm.status == OrderStatus.PACKED.value

    # WhatsApp Hindi message check
    wa_hi = client.get(f"/api/v1/packing/tasks/{farm_task['id']}/whatsapp-text?lang=hi")
    assert wa_hi.status_code == 200
    assert "टमाटर" in wa_hi.json()["message"]
    assert "ORD-92001 / Hotel Taj" in wa_hi.json()["message"]

    # --- FLOW 2: CENTRAL STORE MODE (future) ---
    store_task_res = client.post(
        "/api/v1/packing/tasks",
        headers=headers,
        json={
            "packing_location_type": "central_store",
            "order_id": str(order_store.id),
            "items": [
                {
                    "product_id": str(tomato.id),
                    "packaging_material_id": box_id,
                    "target_quantity": "15.000",
                    "pack_count": 3,
                    "weight_per_pack": "5.000",
                }
            ],
        },
    )
    assert store_task_res.status_code == 201
    store_task = store_task_res.json()
    assert store_task["farmer_id"] is None

    # Issue materials in central_store mode keeps stock in warehouse (16)
    s_issue = client.post(
        f"/api/v1/packing/tasks/{store_task['id']}/issue-materials",
        headers=headers,
    )
    assert s_issue.status_code == 200
    assert client.get("/api/v1/packaging/summary").json()["warehouse_total_units"] == "16.000"

    # Mark packed -> consumes 3 boxes directly from warehouse (16->13), order moves to 'packed'
    s_packed = client.post(
        f"/api/v1/packing/tasks/{store_task['id']}/transition",
        headers=headers,
        json={"to_status": "packed"},
    )
    assert s_packed.status_code == 200
    assert client.get("/api/v1/packaging/summary").json()["warehouse_total_units"] == "13.000"
    db_session.refresh(order_store)
    assert order_store.status == OrderStatus.PACKED.value


def test_farmer_portal_packing_tasks_and_balances_are_scoped(
    client: TestClient, db_session: Session
) -> None:
    csrf_admin = _login_packing_admin(client, db_session, "fp.admin@aslfarm.test")
    admin_headers = {"X-CSRF-Token": csrf_admin}

    cat = ProductCategory(name="LeafyFP", slug="leafy-fp")
    db_session.add(cat)
    db_session.flush()
    spinach = Product(
        product_code="PRD-93001",
        name="Spinach FP",
        hindi_name="पालक",
        category_id=cat.id,
        base_unit="kg",
    )
    f_user_a = User(
        full_name="Farmer A",
        mobile_number="+919800011111",
        account_category=AccountCategory.FARMER.value,
        status=AccountStatus.ACTIVE.value,
        mobile_verified=True,
        password_hash=hash_password("FarmerPass#2026"),
    )
    f_user_b = User(
        full_name="Farmer B",
        mobile_number="+919800022222",
        account_category=AccountCategory.FARMER.value,
        status=AccountStatus.ACTIVE.value,
        mobile_verified=True,
        password_hash=hash_password("FarmerPass#2026"),
    )
    db_session.add_all([spinach, f_user_a, f_user_b])
    db_session.flush()
    farmer_a = Farmer(
        farmer_code="FRM-93001",
        full_name="Farmer A",
        mobile_number="+919800011111",
        village="Barabanki",
        district="Barabanki",
        pickup_address="Farm A",
        linked_user_id=f_user_a.id,
    )
    farmer_b = Farmer(
        farmer_code="FRM-93002",
        full_name="Farmer B",
        mobile_number="+919800022222",
        village="Barabanki",
        district="Barabanki",
        pickup_address="Farm B",
        linked_user_id=f_user_b.id,
    )
    db_session.add_all([farmer_a, farmer_b])
    db_session.commit()

    # Seed consumable bag & issue a farm task to Farmer A
    bag_res = client.post(
        "/api/v1/packaging/materials",
        headers=admin_headers,
        json={
            "name": "1kg Mesh Bag",
            "hindi_name": "1 किलो जाली बैग",
            "material_type": "consumable",
            "unit": "piece",
            "unit_cost": "3.00",
        },
    )
    bag_id = bag_res.json()["id"]
    client.post(
        "/api/v1/packaging/movements",
        headers=admin_headers,
        json={"material_id": bag_id, "movement_type": "purchase_in", "quantity": "50.000"},
    )
    task_a = client.post(
        "/api/v1/packing/tasks",
        headers=admin_headers,
        json={
            "packing_location_type": "farm",
            "farmer_id": str(farmer_a.id),
            "items": [
                {
                    "product_id": str(spinach.id),
                    "packaging_material_id": bag_id,
                    "target_quantity": "10.000",
                    "pack_count": 10,
                }
            ],
        },
    ).json()
    client.post(
        f"/api/v1/packing/tasks/{task_a['id']}/issue-materials",
        headers=admin_headers,
    )

    # Log in as Farmer B: should NOT see or update Farmer A's task
    login_b = client.post(
        "/api/v1/auth/login",
        json={"identifier": "+919800022222", "password": "FarmerPass#2026"},
    )
    assert login_b.status_code == 200
    headers_b = {"X-CSRF-Token": login_b.cookies["asl_csrf_token"]}
    assert client.get("/api/v1/farmer-portal/packing-tasks").json() == []
    assert (
        client.post(
            f"/api/v1/farmer-portal/packing-tasks/{task_a['id']}/mark-packed",
            headers=headers_b,
        ).status_code
        == 403
    )

    # Log in as Farmer A: sees task & 10 mesh bags, marks packed -> bags drop to 0
    login_a = client.post(
        "/api/v1/auth/login",
        json={"identifier": "+919800011111", "password": "FarmerPass#2026"},
    )
    assert login_a.status_code == 200
    headers_a = {"X-CSRF-Token": login_a.cookies["asl_csrf_token"]}
    tasks_a = client.get("/api/v1/farmer-portal/packing-tasks").json()
    assert len(tasks_a) == 1
    assert tasks_a[0]["id"] == task_a["id"]
    bals_a = client.get("/api/v1/farmer-portal/packaging-balances").json()
    assert len(bals_a) == 1
    assert bals_a[0]["quantity_held"] == "10.000"

    mark_res = client.post(
        f"/api/v1/farmer-portal/packing-tasks/{task_a['id']}/mark-packed",
        headers=headers_a,
    )
    assert mark_res.status_code == 200
    assert mark_res.json()["status"] == "packed"
    assert client.get("/api/v1/farmer-portal/packaging-balances").json() == []
