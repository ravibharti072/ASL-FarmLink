"""Automation workflow boundary definitions for future AI and ops workflows."""

from abc import ABC, abstractmethod
from typing import Any


class BaseAutomationWorkflow(ABC):
    """Abstract contract for future demand forecasting, procurement, and dispatch automation."""

    workflow_name: str

    @abstractmethod
    async def execute(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Execute the automation workflow with validated input payload."""
