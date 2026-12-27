"""Audit logging and security event recording service."""

from typing import Any
from uuid import UUID

from sqlalchemy.orm import Session

from app.core.logging import request_id_ctx
from app.models.audit import AuditLog, SecurityEvent
from app.repositories.audit_repo import AuditRepository

REDACT_KEYS = frozenset(
    {
        "password",
        "password_hash",
        "otp",
        "otp_hash",
        "token",
        "access_token",
        "refresh_token",
        "csrf",
        "secret",
        "mfa_secret",
        "recovery_code",
        "provisioning_uri",
        "authorization",
        "cookie",
        "api_key",
        "apikey",
        "pin",
        "cvv",
        "bank_account",
        "account_number",
        "ifsc_code",
        "upi_id",
    }
)


def _sanitize_value(key: str, value: Any) -> Any:
    if any(r in key.lower() for r in REDACT_KEYS):
        return "[REDACTED]"
    if isinstance(value, dict):
        return {k: _sanitize_value(str(k), v) for k, v in value.items()}
    if isinstance(value, list):
        return [_sanitize_value(key, item) for item in value]
    return value


def _sanitize_dict(data: dict[str, Any] | None) -> dict[str, Any]:
    if not data:
        return {}
    return {k: _sanitize_value(str(k), v) for k, v in data.items()}


class AuditService:
    """Records immutable audit logs and security events."""

    def __init__(self, db: Session) -> None:
        self.repo = AuditRepository(db)

    def log_action(
        self,
        *,
        actor_id: UUID | None,
        target_entity_type: str,
        target_entity_id: str | UUID | None,
        action: str,
        result: str = "success",
        ip_address: str | None = None,
        details: dict[str, Any] | None = None,
    ) -> AuditLog:
        entry = AuditLog(
            actor_id=actor_id,
            target_entity_type=target_entity_type,
            target_entity_id=str(target_entity_id) if target_entity_id is not None else None,
            action=action,
            result=result,
            request_id=request_id_ctx.get(),
            ip_address=ip_address,
            details=_sanitize_dict(details),
            created_by=str(actor_id) if actor_id else None,
        )
        return self.repo.create_audit_log(entry)

    def record_security_event(
        self,
        *,
        user_id: UUID | None,
        event_type: str,
        severity: str = "info",
        ip_address: str | None = None,
        user_agent: str | None = None,
        metadata: dict[str, Any] | None = None,
    ) -> SecurityEvent:
        event = SecurityEvent(
            user_id=user_id,
            event_type=event_type,
            severity=severity,
            ip_address=ip_address,
            user_agent=user_agent[:500] if user_agent else None,
            request_id=request_id_ctx.get(),
            metadata_json=_sanitize_dict(metadata),
            created_by=str(user_id) if user_id else None,
        )
        return self.repo.create_security_event(event)

    def list_audit_logs(
        self,
        *,
        actor_id: UUID | None = None,
        target_entity_id: str | None = None,
        action: str | None = None,
        offset: int = 0,
        limit: int = 20,
    ) -> tuple[list[AuditLog], int]:
        return self.repo.list_audit_logs(
            actor_id=actor_id,
            target_entity_id=target_entity_id,
            action=action,
            offset=offset,
            limit=limit,
        )

    def list_security_events(
        self,
        *,
        user_id: UUID | None = None,
        event_type: str | None = None,
        severity: str | None = None,
        offset: int = 0,
        limit: int = 20,
    ) -> tuple[list[SecurityEvent], int]:
        return self.repo.list_security_events(
            user_id=user_id,
            event_type=event_type,
            severity=severity,
            offset=offset,
            limit=limit,
        )
