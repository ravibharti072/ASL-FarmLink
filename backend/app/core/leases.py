"""Database-backed advisory leases for multi-instance EC2 background jobs."""

import time

from sqlalchemy import case, or_
from sqlalchemy.dialects.postgresql import insert as postgres_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.orm import Session

from app.models.runtime import SchedulerLease


def try_acquire_scheduler_lease(
    db: Session,
    lease_name: str,
    owner_id: str,
    *,
    ttl_seconds: int = 30,
) -> bool:
    """Atomically acquire or renew a named scheduler lease (PostgreSQL & SQLite compatible)."""
    now = int(time.time())
    expires_at = now + max(1, ttl_seconds)
    expired = SchedulerLease.expires_at <= now
    same_owner = SchedulerLease.owner_id == owner_id

    dialect = db.get_bind().dialect.name
    insert_fn = postgres_insert if dialect == "postgresql" else sqlite_insert
    stmt = (
        insert_fn(SchedulerLease)
        .values(lease_name=lease_name, owner_id=owner_id, expires_at=expires_at)
        .on_conflict_do_update(
            index_elements=[SchedulerLease.lease_name],
            set_={
                "owner_id": case(
                    (or_(expired, same_owner), owner_id),
                    else_=SchedulerLease.owner_id,
                ),
                "expires_at": case(
                    (or_(expired, same_owner), expires_at), else_=SchedulerLease.expires_at
                ),
            },
            where=or_(expired, same_owner),
        )
        .returning(SchedulerLease.owner_id)
    )
    acquired_owner = db.execute(stmt).scalar_one_or_none()
    db.commit()
    return acquired_owner == owner_id
