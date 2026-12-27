"""Mandi price data source integration boundary."""

from datetime import date
from decimal import Decimal
from typing import Protocol

from pydantic import BaseModel

from app.integrations.base import BaseIntegrationClient


class MandiPriceQuote(BaseModel):
    """Normalized mandi price quote using Decimal precision."""

    commodity: str
    market_name: str
    state: str
    modal_price_inr: Decimal
    unit: str
    reported_date: date


class MandiDataProvider(Protocol):
    """Contract for fetching mandi benchmark prices."""

    async def fetch_daily_prices(
        self, commodity: str, state: str | None = None
    ) -> list[MandiPriceQuote]: ...


class MandiDataClient(BaseIntegrationClient):
    """Boundary stub for mandi price data sources."""

    integration_name = "mandi_price_data"

    async def fetch_daily_prices(
        self, commodity: str, state: str | None = None
    ) -> list[MandiPriceQuote]:
        self.ensure_enabled()
        raise NotImplementedError("Mandi price integration will be implemented in a later phase.")
