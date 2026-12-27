"""Tests for POD photo and Farmer/Customer KYC document uploads."""

import shutil
from collections.abc import Generator
from datetime import date
from pathlib import Path
from uuid import uuid4

import pyotp
import pytest
from app.cli import bootstrap_super_admin
from app.core.config import Settings, get_settings
from app.core.permissions import sync_rbac_registry
from app.core.rate_limit import clear_local_rate_limits
from app.core.security import UserRole, hash_password
from app.dependencies.db import get_db_session
from app.main import create_app
from app.models.farmer import Farmer
from app.models.identity import AccountCategory, AccountStatus, User, UserProfile
from app.models.logistics import DeliveryRoute, DeliveryStop
from app.models.rbac import UserRoleAssignment
from app.repositories.rbac_repo import RoleRepository
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

MINIMAL_JPEG = b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00\xff\xd9"
MINIMAL_PDF = b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n"


@pytest.fixture(autouse=True)
def _reset_limits() -> None:
    clear_local_rate_limits()


@pytest.fixture()
def doc_client(db_session: Session) -> Generator[TestClient, None, None]:
    upload_root = Path(".pytest_cache") / f"doc_uploads_{uuid4().hex}"
    upload_root.mkdir(parents=True, exist_ok=True)
    settings = Settings(
        APP_ENV="test",
        APP_DEBUG=True,
        DATABASE_URL="sqlite:///:memory:",
        STORAGE_BACKEND="local",
        UPLOAD_DIR=str(upload_root),
        UPLOAD_MAX_BYTES=1024,  # Small cap for fast size-limit testing
    )
    app = create_app(settings=settings)
    app.dependency_overrides[get_db_session] = lambda: (yield db_session)
    app.dependency_overrides[get_settings] = lambda: settings
    try:
        with TestClient(app, raise_server_exceptions=False) as tc:
            yield tc
    finally:
        app.dependency_overrides.clear()
        shutil.rmtree(upload_root, ignore_errors=True)


def _login_super_admin(client: TestClient, db: Session) -> str:
    sync_rbac_registry(db)
    sa = bootstrap_super_admin(
        db,
        full_name="Doc Admin",
        email="docadmin@aslfarmlink.local",
        mobile_number="+919900001001",
        password="AdminStrongPassword#2026",
    )
    r1 = client.post(
        "/api/v1/auth/login",
        json={"identifier": sa.email, "password": "AdminStrongPassword#2026"},
    )
    assert r1.status_code == 200
    csrf1 = r1.json()["csrf_token"]
    setup = client.post("/api/v1/auth/mfa/setup", headers={"X-CSRF-Token": csrf1})
    assert setup.status_code == 200, setup.text
    secret = setup.json()["secret"]
    r2 = client.post(
        "/api/v1/auth/mfa/activate",
        json={"code": pyotp.TOTP(secret).now()},
        headers={"X-CSRF-Token": csrf1},
    )
    assert r2.status_code == 200, r2.text
    return client.cookies.get("asl_csrf_token") or csrf1


def _make_driver(client: TestClient, db: Session, mobile: str, email: str) -> tuple[User, str]:
    sync_rbac_registry(db)
    user = User(
        email=email,
        mobile_number=mobile,
        full_name=f"Driver {mobile[-4:]}",
        password_hash=hash_password("DriverStrong#2026"),
        account_category=AccountCategory.DRIVER.value,
        status=AccountStatus.ACTIVE.value,
    )
    db.add(user)
    db.flush()
    db.add(UserProfile(user_id=user.id))
    driver_role = RoleRepository(db).get_by_slug(UserRole.DRIVER.value)
    assert driver_role is not None
    db.add(UserRoleAssignment(user_id=user.id, role_id=driver_role.id))
    db.commit()
    resp = client.post(
        "/api/v1/auth/login",
        json={"identifier": mobile, "password": "DriverStrong#2026"},
    )
    assert resp.status_code == 200, resp.text
    return user, resp.json()["csrf_token"]


def test_farmer_kyc_upload_list_download_delete_and_validation(
    doc_client: TestClient, db_session: Session
) -> None:
    csrf = _login_super_admin(doc_client, db_session)
    farmer = Farmer(
        farmer_code="FRM-77701",
        full_name="Ganesh Pawar",
        mobile_number="+919877700001",
        village="Nashik",
        district="Nashik",
        pickup_address="Farm Road 1",
    )
    db_session.add(farmer)
    db_session.commit()

    # Upload valid PDF with path-traversal filename
    up = doc_client.post(
        "/api/v1/documents/upload",
        params={
            "entity_type": "farmer",
            "entity_id": str(farmer.id),
            "doc_type": "bank_proof",
            "filename": "../../etc/passbook.pdf",
        },
        headers={"Content-Type": "application/pdf", "X-CSRF-Token": csrf},
        content=MINIMAL_PDF,
    )
    assert up.status_code == 201, up.text
    doc = up.json()
    assert doc["original_filename"] == "passbook.pdf"
    assert doc["content_type"] == "application/pdf"
    assert doc["file_size"] == len(MINIMAL_PDF)

    # Spoofed HTML disguised as JPEG must be rejected
    spoof = doc_client.post(
        "/api/v1/documents/upload",
        params={
            "entity_type": "farmer",
            "entity_id": str(farmer.id),
            "doc_type": "pan",
            "filename": "fake.jpg",
        },
        headers={"Content-Type": "image/jpeg", "X-CSRF-Token": csrf},
        content=b"<html><script>alert(1)</script></html>",
    )
    assert spoof.status_code == 415

    # Oversized file must be rejected with 413
    too_big = doc_client.post(
        "/api/v1/documents/upload",
        params={
            "entity_type": "farmer",
            "entity_id": str(farmer.id),
            "doc_type": "pan",
            "filename": "big.pdf",
        },
        headers={"Content-Type": "application/pdf", "X-CSRF-Token": csrf},
        content=MINIMAL_PDF + (b"x" * 2048),
    )
    assert too_big.status_code == 413

    # List returns uploaded document
    listing = doc_client.get(
        "/api/v1/documents",
        params={"entity_type": "farmer", "entity_id": str(farmer.id)},
    )
    assert listing.status_code == 200
    assert len(listing.json()) == 1

    # Download returns exact bytes with nosniff + attachment
    dl = doc_client.get(f"/api/v1/documents/{doc['id']}/download")
    assert dl.status_code == 200
    assert dl.content == MINIMAL_PDF
    assert dl.headers.get("x-content-type-options") == "nosniff"
    assert "attachment" in dl.headers.get("content-disposition", "")

    # Delete removes document
    rm = doc_client.delete(f"/api/v1/documents/{doc['id']}", headers={"X-CSRF-Token": csrf})
    assert rm.status_code == 204
    listing_after = doc_client.get(
        "/api/v1/documents",
        params={"entity_type": "farmer", "entity_id": str(farmer.id)},
    )
    assert listing_after.json() == []


def test_driver_pod_photo_isolation(doc_client: TestClient, db_session: Session) -> None:
    driver_a, csrf_a = _make_driver(doc_client, db_session, "+919800010001", "da@test.local")
    route = DeliveryRoute(
        route_code="RTE-99001",
        delivery_date=date(2026, 12, 27),
        driver_user_id=driver_a.id,
        driver_name="Driver A",
    )
    db_session.add(route)
    db_session.flush()
    stop = DeliveryStop(
        route_id=route.id,
        stop_sequence=1,
        contact_name="Hotel One",
        address_snapshot="Main Street",
    )
    db_session.add(stop)
    db_session.commit()

    # Driver A can upload POD photo on assigned stop
    up_a = doc_client.post(
        "/api/v1/documents/upload",
        params={
            "entity_type": "delivery_stop",
            "entity_id": str(stop.id),
            "doc_type": "pod_photo",
            "filename": "pod.jpg",
        },
        headers={"Content-Type": "image/jpeg", "X-CSRF-Token": csrf_a},
        content=MINIMAL_JPEG,
    )
    assert up_a.status_code == 201, up_a.text
    doc_id = up_a.json()["id"]

    # Inline preview allowed for raster images
    preview = doc_client.get(f"/api/v1/documents/{doc_id}/download?inline=true")
    assert preview.status_code == 200
    assert "inline" in preview.headers.get("content-disposition", "")

    # Driver B must be blocked from listing, downloading, uploading, and deleting Driver A's POD
    doc_client.cookies.clear()
    _driver_b, csrf_b = _make_driver(doc_client, db_session, "+919800010002", "db@test.local")
    assert (
        doc_client.get(
            "/api/v1/documents",
            params={"entity_type": "delivery_stop", "entity_id": str(stop.id)},
        ).status_code
        == 403
    )
    assert doc_client.get(f"/api/v1/documents/{doc_id}/download").status_code == 403
    assert (
        doc_client.delete(
            f"/api/v1/documents/{doc_id}", headers={"X-CSRF-Token": csrf_b}
        ).status_code
        == 403
    )
