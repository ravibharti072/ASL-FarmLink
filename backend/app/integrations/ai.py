"""OpenAI API integration boundary for AI-powered business automation."""

from typing import Any, Protocol

from app.integrations.base import BaseIntegrationClient


class AIProvider(Protocol):
    """Contract for LLM-assisted order parsing, voice transcription, and ops support."""

    async def generate_structured_output(
        self, prompt: str, schema: dict[str, Any]
    ) -> dict[str, Any]: ...


class OpenAIClient(BaseIntegrationClient):
    """Boundary stub for OpenAI API."""

    integration_name = "openai_api"

    async def generate_structured_output(
        self, prompt: str, schema: dict[str, Any]
    ) -> dict[str, Any]:
        self.ensure_enabled()
        raise NotImplementedError("OpenAI integration will be implemented in a later phase.")
