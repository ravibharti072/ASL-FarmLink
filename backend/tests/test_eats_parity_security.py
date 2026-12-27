"""Tests for ASL-Eats parity systems: DB rate limits, scheduler leases, Origin guard, no-store."""

import time

import pytest
from app.core.leases import try_acquire_scheduler_lease
from app.core.rate_limit import (
    RateLimitExceededException,
    _enforce_db_rate_limit,
    clear_expired_rate_limit_windows,
    hash_rate_limit_key,
)
from app.models.base import Base
from app.models.runtime import AuthAttemptWindow, SchedulerLease
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool


def _make_temp_session_factory():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    return sessionmaker(bind=engine, autocommit=False, autoflush=False, expire_on_commit=False)


def test_db_rate_limit_persists_hashes_keys_and_cleans_expired() -> None:
    factory = _make_temp_session_factory()
    raw_identifier = "sensitive-user@example.com"
    key_hash = hash_rate_limit_key("login", raw_identifier)

    # Raw identifier must never appear in stored hash
    assert raw_identifier not in key_hash
    assert len(key_hash) == 64

    # First 3 requests succeed
    for _ in range(3):
        assert _enforce_db_rate_limit(
            key_hash=key_hash,
            max_requests=3,
            window_seconds=60,
            session_factory=factory,
        )

    # 4th request raises 429
    with pytest.raises(RateLimitExceededException):
        _enforce_db_rate_limit(
            key_hash=key_hash,
            max_requests=3,
            window_seconds=60,
            session_factory=factory,
        )

    # Row exists in DB with keyed hash only
    with factory() as db:
        row = db.scalar(select(AuthAttemptWindow).where(AuthAttemptWindow.key_hash == key_hash))
        assert row is not None
        assert row.attempts == 3
        # Force expiry and verify cleanup removes it
        row.expires_at = int(time.time()) - 1
        db.commit()
        deleted = clear_expired_rate_limit_windows(db)
        assert deleted == 1

    # Fresh window allowed again after expiry
    assert _enforce_db_rate_limit(
        key_hash=key_hash,
        max_requests=3,
        window_seconds=60,
        session_factory=factory,
    )


def test_scheduler_lease_mutual_exclusion_and_expiry() -> None:
    factory = _make_temp_session_factory()
    with factory() as db:
        assert try_acquire_scheduler_lease(db, "whatsapp_reminders", "ec2-a", ttl_seconds=60)
        # Same owner can renew
        assert try_acquire_scheduler_lease(db, "whatsapp_reminders", "ec2-a", ttl_seconds=60)
        # Second worker cannot steal active lease
        assert not try_acquire_scheduler_lease(db, "whatsapp_reminders", "ec2-b", ttl_seconds=60)

        # Once expired, second worker acquires it
        lease = db.get(SchedulerLease, "whatsapp_reminders")
        assert lease is not None
        lease.expires_at = int(time.time()) - 1
        db.commit()

        assert try_acquire_scheduler_lease(db, "whatsapp_reminders", "ec2-b", ttl_seconds=60)
        assert not try_acquire_scheduler_lease(db, "whatsapp_reminders", "ec2-a", ttl_seconds=60)


def test_origin_guard_and_api_no_store_headers(client: TestClient) -> None:
    # GET /api/v1/health includes Cache-Control: no-store
    health = client.get("/api/v1/health")
    assert health.status_code == 200
    assert health.headers.get("cache-control") == "no-store"

    # Untrusted Origin on mutating request is rejected with 403 before hitting route logic
    blocked = client.post(
        "/api/v1/auth/login",
        json={"identifier": "admin@test.local", "password": "wrong"},
        headers={"Origin": "https://evil.example.com"},
    )
    assert blocked.status_code == 403
    assert blocked.json()["error"]["code"] == "UNTRUSTED_ORIGIN"
    assert blocked.headers.get("cache-control") == "no-store"

    # Trusted Origin is allowed through to normal route logic (not 403 UNTRUSTED_ORIGIN)
    trusted = client.post(
        "/api/v1/auth/login",
        json={"identifier": "nobody@test.local", "password": "WrongPassword123"},
        headers={"Origin": "http://localhost:3000"},
    )
    assert trusted.status_code != 403
    assert trusted.headers.get("cache-control") == "no-store"
