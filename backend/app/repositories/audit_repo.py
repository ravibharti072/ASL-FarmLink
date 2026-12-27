"""Repository for immutable audit logs and security events."""

from uuid import UUID

from sqlalchemy import desc, func, select
from sqlalchemy.orm import Session

from app.models.audit import AuditLog, SecurityEvent


class AuditRepository:
    """Append-only persistence and querying for AuditLog and SecurityEvent."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def create_audit_log(self, log: AuditLog) -> AuditLog:
        self.db.add(log)
        self.db.flush()
        return log

    def create_security_event(self, event: SecurityEvent) -> SecurityEvent:
        self.db.add(event)
        self.db.flush()
        return event

    def list_audit_logs(
        self,
        *,
        actor_id: UUID | None = None,
        target_entity_id: str | None = None,
        action: str | None = None,
        offset: int = 0,
        limit: int = 20,
    ) -> tuple[list[AuditLog], int]:
        stmt = select(AuditLog)
        count_stmt = select(func.count(AuditLog.id))
        if actor_id is not None:
            stmt = stmt.where(AuditLog.actor_id == actor_id)
            count_stmt = count_stmt.where(AuditLog.actor_id == actor_id)
        if target_entity_id is not None:
            stmt = stmt.where(AuditLog.target_entity_id == target_entity_id)
            count_stmt = count_stmt.where(AuditLog.target_entity_id == target_entity_id)
        if action:
            stmt = stmt.where(AuditLog.action == action)
            count_stmt = count_stmt.where(AuditLog.action == action)

        total = int(self.db.scalar(count_stmt) or 0)
        items = list(
            self.db.scalars(
                stmt.order_by(desc(AuditLog.created_at)).offset(offset).limit(limit)
            ).all()
        )
        return items, total

    def list_security_events(
        self,
        *,
        user_id: UUID | None = None,
        event_type: str | None = None,
        severity: str | None = None,
        offset: int = 0,
        limit: int = 20,
    ) -> tuple[list[SecurityEvent], int]:
        stmt = select(SecurityEvent)
        count_stmt = select(func.count(SecurityEvent.id))
        if user_id is not None:
            stmt = stmt.where(SecurityEvent.user_id == user_id)
            count_stmt = count_stmt.where(SecurityEvent.user_id == user_id)
        if event_type:
            stmt = stmt.where(SecurityEvent.event_type == event_type)
            count_stmt = count_stmt.where(SecurityEvent.event_type == event_type)
        if severity:
            stmt = stmt.where(SecurityEvent.severity == severity)
            count_stmt = count_stmt.where(SecurityEvent.severity == severity)

        total = int(self.db.scalar(count_stmt) or 0)
        items = list(
            self.db.scalars(
                stmt.order_by(desc(SecurityEvent.created_at)).offset(offset).limit(limit)
            ).all()
        )
        return items, total
