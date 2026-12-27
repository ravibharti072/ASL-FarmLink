"""Voice call and IVR provider integration boundary."""

from typing import Protocol

from app.integrations.base import BaseIntegrationClient


class VoiceIVRProvider(Protocol):
    """Contract for outbound/inbound voice and IVR workflows."""

    async def initiate_call(self, recipient_phone: str, flow_id: str) -> dict[str, str]: ...


class VoiceIVRClient(BaseIntegrationClient):
    """Boundary stub for Voice/IVR providers."""

    integration_name = "voice_ivr"

    async def initiate_call(self, recipient_phone: str, flow_id: str) -> dict[str, str]:
        self.ensure_enabled()
        raise NotImplementedError("Voice/IVR integration will be implemented in a later phase.")
