"""UTC storage and Asia/Kolkata display datetime utilities."""

from datetime import UTC, date, datetime
from zoneinfo import ZoneInfo

BUSINESS_TZ = ZoneInfo("Asia/Kolkata")


def utc_now() -> datetime:
    """Return the current timezone-aware UTC datetime."""
    return datetime.now(UTC)


def business_today(tz_name: str = "Asia/Kolkata") -> date:
    """Return the current calendar date in the business timezone (default Asia/Kolkata)."""
    return to_business_timezone(utc_now(), tz_name=tz_name).date()


def to_business_timezone(dt: datetime, tz_name: str = "Asia/Kolkata") -> datetime:
    """Convert a datetime to the business display timezone (default Asia/Kolkata)."""
    target_tz = ZoneInfo(tz_name)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    return dt.astimezone(target_tz)
