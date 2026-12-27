"""Shared helpers for resolving the active approved product price as of a business date."""

from collections.abc import Iterable
from datetime import date, datetime
from typing import Protocol

from app.utils.datetime import to_business_timezone, utc_now


class _PriceLike(Protocol):
    approval_status: str
    effective_date: date
    is_current: bool
    created_at: datetime


def resolve_current_approved_price[PriceT: _PriceLike](
    prices: Iterable[PriceT],
    *,
    as_of_date: date | None = None,
) -> PriceT | None:
    """Return the latest approved price effective on or before `as_of_date` (Asia/Kolkata).

    Ensures future-dated approved prices automatically take effect at midnight IST
    without requiring a background cron job to flip `is_current`.
    """
    today = as_of_date or to_business_timezone(utc_now()).date()
    eligible = [p for p in prices if p.approval_status == "approved" and p.effective_date <= today]
    if not eligible:
        return None
    eligible.sort(
        key=lambda p: (
            p.effective_date,
            bool(p.is_current),
            p.created_at,
        ),
        reverse=True,
    )
    return eligible[0]
