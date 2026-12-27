"""Maps and route optimization integration boundary."""

from typing import Any, Protocol

from app.integrations.base import BaseIntegrationClient


class MapsRoutingProvider(Protocol):
    """Contract for distance matrix and delivery route optimization."""

    async def optimize_route(
        self, origin: tuple[float, float], stops: list[tuple[float, float]]
    ) -> dict[str, Any]: ...


class MapsRoutingClient(BaseIntegrationClient):
    """Boundary stub for maps and route optimization."""

    integration_name = "maps_routing"

    async def optimize_route(
        self, origin: tuple[float, float], stops: list[tuple[float, float]]
    ) -> dict[str, Any]:
        self.ensure_enabled()
        raise NotImplementedError(
            "Maps & routing integration will be implemented in a later phase."
        )
