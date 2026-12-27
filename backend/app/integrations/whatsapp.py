"""Meta WhatsApp Cloud API integration boundary."""

import hashlib
import hmac
import re
import uuid
from typing import Literal, Protocol

import httpx

from app.core.config import Settings
from app.integrations.base import BaseIntegrationClient

_WHITESPACE_RUN_RE = re.compile(r"[ \t]+")
_MULTI_NEWLINE_RE = re.compile(r"[\r\n]+")
_MAX_TEMPLATE_PARAM_LEN = 1024


def sanitize_template_param(value: str) -> str:
    """Sanitize a text parameter to comply with Meta WhatsApp Cloud API rules.

    Meta rejects template body parameters containing newlines, tabs, or more than
    4 consecutive spaces (HTTP 400).
    """
    collapsed_lines = _MULTI_NEWLINE_RE.sub(" | ", value)
    normalized = _WHITESPACE_RUN_RE.sub(" ", collapsed_lines).strip()
    if len(normalized) > _MAX_TEMPLATE_PARAM_LEN:
        normalized = normalized[: _MAX_TEMPLATE_PARAM_LEN - 3].rstrip() + "..."
    return normalized


class WhatsAppProvider(Protocol):
    """Contract for sending WhatsApp messages."""

    async def send_template_message(
        self, recipient_phone: str, template_name: str, parameters: list[str]
    ) -> dict[str, str]: ...


class MetaWhatsAppClient(BaseIntegrationClient):
    """Official Meta WhatsApp Cloud API client with fail-closed guard."""

    integration_name = "whatsapp_cloud_api"

    def __init__(
        self,
        enabled: bool = False,
        *,
        provider_mode: Literal["disabled", "meta"] = "disabled",
        api_base_url: str = "https://graph.facebook.com/v21.0",
        phone_number_id: str = "",
        access_token: str = "",
    ) -> None:
        super().__init__(enabled=enabled and provider_mode != "disabled")
        self.provider_mode = provider_mode
        self.api_base_url = api_base_url.rstrip("/")
        self.phone_number_id = phone_number_id
        self.access_token = access_token

    @classmethod
    def from_settings(cls, settings: Settings) -> "MetaWhatsAppClient":
        mode = settings.WHATSAPP_PROVIDER
        enabled = settings.WHATSAPP_API_ENABLED and mode != "disabled"
        return cls(
            enabled=enabled,
            provider_mode=mode,
            api_base_url=settings.WHATSAPP_API_BASE_URL,
            phone_number_id=settings.WHATSAPP_PHONE_NUMBER_ID,
            access_token=settings.WHATSAPP_ACCESS_TOKEN,
        )

    @staticmethod
    def verify_webhook_signature(
        raw_body: bytes, signature_header: str | None, app_secret: str
    ) -> bool:
        """Verify Meta X-Hub-Signature-256 HMAC SHA-256 signature (fail closed)."""
        if not app_secret:
            return False
        if not signature_header or not signature_header.startswith("sha256="):
            return False
        expected = hmac.new(app_secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
        provided = signature_header.removeprefix("sha256=").strip()
        return hmac.compare_digest(expected.encode("utf-8"), provided.encode("utf-8"))

    def send_message_sync(
        self,
        *,
        recipient_phone: str,
        message_type: Literal["text", "template"],
        body: str,
        template_name: str | None = None,
        language_code: str = "en",
        parameters: list[str] | None = None,
    ) -> dict[str, str]:
        """Send a WhatsApp message synchronously via Meta Cloud API."""
        self.ensure_enabled()

        if not self.phone_number_id or not self.access_token:
            raise RuntimeError("Meta WhatsApp credentials are not configured.")

        url = f"{self.api_base_url}/{self.phone_number_id}/messages"
        headers = {
            "Authorization": f"Bearer {self.access_token}",
            "Content-Type": "application/json",
        }
        if message_type == "template":
            if not (template_name and template_name.strip()):
                raise ValueError("template_name is required for WhatsApp template messages.")
            raw_params = parameters or [body]
            sanitized_params = [sanitize_template_param(p) for p in raw_params]
            if any(not p for p in sanitized_params):
                raise ValueError("WhatsApp template parameters cannot be empty.")
            payload: dict = {
                "messaging_product": "whatsapp",
                "to": recipient_phone,
                "type": "template",
                "template": {
                    "name": template_name.strip(),
                    "language": {"code": language_code},
                    "components": [
                        {
                            "type": "body",
                            "parameters": [{"type": "text", "text": p} for p in sanitized_params],
                        }
                    ],
                },
            }
        else:
            payload = {
                "messaging_product": "whatsapp",
                "to": recipient_phone,
                "type": "text",
                "text": {"body": body},
            }

        with httpx.Client(timeout=10.0) as client:
            resp = client.post(url, headers=headers, json=payload)
            resp.raise_for_status()
            data = resp.json()
            msg_id = (
                data.get("messages", [{}])[0].get("id")
                or f"wamid.meta.{uuid.uuid4().hex[:16]}"
            )
            return {"meta_message_id": str(msg_id), "provider": "meta", "status": "sent"}

    async def send_template_message(
        self, recipient_phone: str, template_name: str, parameters: list[str]
    ) -> dict[str, str]:
        self.ensure_enabled()
        return self.send_message_sync(
            recipient_phone=recipient_phone,
            message_type="template",
            body=" ".join(parameters),
            template_name=template_name,
            parameters=parameters,
        )
