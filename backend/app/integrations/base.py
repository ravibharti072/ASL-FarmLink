"""Shared integration boundary contracts and disabled-service guard."""

from app.core.exceptions import ServiceUnavailableException


class IntegrationDisabledError(ServiceUnavailableException):
    """Raised when an external integration is invoked while disabled."""

    def __init__(self, integration_name: str) -> None:
        super().__init__(
            message=f"Integration '{integration_name}' is not enabled in this environment.",
            details={"integration": integration_name},
        )


class BaseIntegrationClient:
    """Base class for external service integration adapters."""

    integration_name: str = "unknown"

    def __init__(self, enabled: bool = False) -> None:
        self.enabled = enabled

    def ensure_enabled(self) -> None:
        """Fail closed if the integration is not explicitly enabled."""
        if not self.enabled:
            raise IntegrationDisabledError(self.integration_name)
