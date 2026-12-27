"""Foundational background tasks for worker verification."""

from app.core.logging import get_logger
from app.utils.datetime import utc_now
from app.workers.celery_app import celery_app

logger = get_logger(__name__)


@celery_app.task(name="app.workers.tasks.system_ping")
def system_ping() -> dict[str, str]:
    """Lightweight task to verify Celery worker execution."""
    timestamp = utc_now().isoformat()
    logger.info("celery_system_ping_executed", timestamp_utc=timestamp)
    return {"status": "pong", "timestamp_utc": timestamp}
