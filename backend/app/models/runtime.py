"""Runtime infrastructure models: DB-backed rate-limit windows and scheduler leases."""

from sqlalchemy import Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class AuthAttemptWindow(Base):
    """Persistent keyed rate-limit bucket shared across workers without requiring Redis."""

    __tablename__ = "auth_attempt_windows"

    key_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    expires_at: Mapped[int] = mapped_column(Integer, nullable=False, index=True)


class SchedulerLease(Base):
    """Distributed advisory lease ensuring background jobs run on a single EC2 worker at a time."""

    __tablename__ = "scheduler_leases"

    lease_name: Mapped[str] = mapped_column(String(80), primary_key=True)
    owner_id: Mapped[str] = mapped_column(String(120), nullable=False)
    expires_at: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
