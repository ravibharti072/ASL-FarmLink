"""Distributed rate limiting backed by Redis (optional) or PostgreSQL/SQLite."""

import hashlib
import hmac
import time
from collections import defaultdict
from threading import Lock

from fastapi import status
from redis.exceptions import RedisError
from sqlalchemy import case, delete, or_
from sqlalchemy.dialects.postgresql import insert as postgres_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core import database as db_module
from app.core.config import Settings, get_settings
from app.core.exceptions import AppException, ServiceUnavailableException
from app.core.redis import get_redis_client
from app.models.runtime import AuthAttemptWindow


class RateLimitExceededException(AppException):
    """Raised when a caller exceeds the configured rate limit."""

    def __init__(self, retry_after_seconds: int = 60) -> None:
        super().__init__(
            message="Too many requests. Please try again later.",
            code="RATE_LIMIT_EXCEEDED",
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            details={"retry_after_seconds": retry_after_seconds},
        )


_local_buckets: dict[str, list[float]] = defaultdict(list)
_local_lock = Lock()
_redis_backoff_until: float = 0.0
_DEV_REDIS_BACKOFF_SECONDS = 30.0
_MAX_LOCAL_BUCKETS = 10_000
_last_prune_mono: float = 0.0
_PRUNE_INTERVAL_SECONDS = 60.0


def hash_rate_limit_key(bucket: str, key: str, *, settings: Settings | None = None) -> str:
    """Return a keyed HMAC-SHA256 digest so raw IPs/emails are never persisted."""
    cfg = settings or get_settings()
    raw = f"rl:{bucket}:{key}".encode()
    return hmac.new(cfg.SECRET_KEY.encode("utf-8"), raw, hashlib.sha256).hexdigest()


def clear_expired_rate_limit_windows(db: Session) -> int:
    """Delete expired rate-limit rows from auth_attempt_windows."""
    now = int(time.time())
    result = db.execute(delete(AuthAttemptWindow).where(AuthAttemptWindow.expires_at <= now))
    db.commit()
    return int(result.rowcount or 0)


def _enforce_db_rate_limit(
    *,
    key_hash: str,
    max_requests: int,
    window_seconds: int,
    session_factory=None,
) -> bool:
    """Atomically increment a DB-backed rate-limit bucket.

    Returns True if handled by DB, or False if the DB table is unavailable (e.g. unmigrated dev DB).
    """
    factory = session_factory or db_module.SessionLocal
    now = int(time.time())
    expires_at = now + max(1, window_seconds)
    expired = AuthAttemptWindow.expires_at <= now

    try:
        with factory() as db:
            dialect = db.get_bind().dialect.name
            insert_fn = postgres_insert if dialect == "postgresql" else sqlite_insert
            stmt = (
                insert_fn(AuthAttemptWindow)
                .values(key_hash=key_hash, attempts=1, expires_at=expires_at)
                .on_conflict_do_update(
                    index_elements=[AuthAttemptWindow.key_hash],
                    set_={
                        "attempts": case((expired, 1), else_=AuthAttemptWindow.attempts + 1),
                        "expires_at": case(
                            (expired, expires_at), else_=AuthAttemptWindow.expires_at
                        ),
                    },
                    where=or_(expired, AuthAttemptWindow.attempts < max_requests),
                )
                .returning(AuthAttemptWindow.attempts)
            )
            attempt = db.execute(stmt).scalar_one_or_none()
            db.commit()
    except SQLAlchemyError:
        return False

    if attempt is None:
        raise RateLimitExceededException(retry_after_seconds=max(1, window_seconds))
    return True


def enforce_rate_limit(
    *,
    bucket: str,
    key: str,
    max_requests: int,
    window_seconds: int,
    settings: Settings | None = None,
) -> None:
    """Enforce a distributed rate limit using Redis (when enabled) or PostgreSQL/SQLite."""
    global _redis_backoff_until
    cfg = settings or get_settings()
    redis_key = f"rl:{bucket}:{key}"

    now_mono = time.monotonic()
    should_try_redis = (
        cfg.REDIS_ENABLED
        and cfg.APP_ENV != "test"
        and (cfg.is_production or now_mono >= _redis_backoff_until)
    )

    if should_try_redis:
        try:
            client = get_redis_client()
            try:
                pipe = client.pipeline()
                pipe.incr(redis_key)
                pipe.ttl(redis_key)
                count, ttl = pipe.execute()
                if int(ttl) < 0:
                    client.expire(redis_key, window_seconds)
                    ttl = window_seconds
                if int(count) > max_requests:
                    raise RateLimitExceededException(retry_after_seconds=max(1, int(ttl)))
                return
            finally:
                client.close()
        except RateLimitExceededException:
            raise
        except RedisError as exc:
            if cfg.is_production:
                raise ServiceUnavailableException(
                    message="Rate-limiting service unavailable; request blocked for safety."
                ) from exc
            _redis_backoff_until = time.monotonic() + _DEV_REDIS_BACKOFF_SECONDS

    # DB-backed persistent rate limiting (ASL-Eats parity — survives restarts & multi-EC2).
    if cfg.APP_ENV != "test":
        key_hash = hash_rate_limit_key(bucket, key, settings=cfg)
        handled = _enforce_db_rate_limit(
            key_hash=key_hash,
            max_requests=max_requests,
            window_seconds=window_seconds,
        )
        if handled:
            return
        if cfg.is_production:
            raise ServiceUnavailableException(
                message="Rate-limiting service unavailable; request blocked for safety."
            )

    # Local in-memory fallback for unit tests or unmigrated local dev DBs
    global _last_prune_mono
    now = time.monotonic()
    cutoff = now - window_seconds
    with _local_lock:
        if (
            now - _last_prune_mono >= _PRUNE_INTERVAL_SECONDS
            or len(_local_buckets) > _MAX_LOCAL_BUCKETS
        ):
            stale_keys = [
                k for k, ts in _local_buckets.items() if not ts or ts[-1] <= now - 3600.0
            ]
            for k in stale_keys:
                del _local_buckets[k]
            if len(_local_buckets) > _MAX_LOCAL_BUCKETS:
                overflow = len(_local_buckets) - _MAX_LOCAL_BUCKETS
                for k, _ in sorted(_local_buckets.items(), key=lambda kv: kv[1][-1])[:overflow]:
                    del _local_buckets[k]
            _last_prune_mono = now
        timestamps = [t for t in _local_buckets[redis_key] if t > cutoff]
        if len(timestamps) >= max_requests:
            _local_buckets[redis_key] = timestamps
            raise RateLimitExceededException(retry_after_seconds=window_seconds)
        timestamps.append(now)
        _local_buckets[redis_key] = timestamps


def clear_local_rate_limits() -> None:
    """Clear in-memory rate limit buckets (for unit test isolation)."""
    with _local_lock:
        _local_buckets.clear()
