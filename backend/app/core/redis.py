"""Redis client factory and connectivity check."""

from redis import Redis
from redis.exceptions import RedisError

from app.core.config import get_settings


def get_redis_client() -> Redis:
    """Return a configured Redis client instance."""
    settings = get_settings()
    timeout = 0.25 if settings.is_development else 2.0
    return Redis.from_url(
        settings.REDIS_URL,
        decode_responses=True,
        socket_connect_timeout=timeout,
        socket_timeout=timeout,
    )


def check_redis_connection(client: Redis | None = None) -> bool:
    """Ping Redis to verify connectivity."""
    redis_client = client or get_redis_client()
    try:
        return bool(redis_client.ping())
    except RedisError:
        return False
    finally:
        if client is None:
            redis_client.close()
