"""Repositories for internal notifications and company settings."""

from uuid import UUID

from sqlalchemy import desc, func, or_, select, update
from sqlalchemy.orm import Session

from app.models.system import CompanySettings, Notification
from app.utils.datetime import utc_now


class NotificationRepository:
    """Data access for internal notifications."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def create(self, notification: Notification) -> Notification:
        self.db.add(notification)
        self.db.flush()
        return notification

    def _scope_condition(self, user_id: UUID, *, include_broadcast: bool):
        if include_broadcast:
            return or_(Notification.user_id == user_id, Notification.user_id.is_(None))
        return Notification.user_id == user_id

    def get_for_user(
        self, notification_id: UUID, user_id: UUID, *, include_broadcast: bool = True
    ) -> Notification | None:
        return self.db.scalar(
            select(Notification).where(
                Notification.id == notification_id,
                self._scope_condition(user_id, include_broadcast=include_broadcast),
            )
        )

    def list_for_user(
        self, user_id: UUID, limit: int = 20, *, include_broadcast: bool = True
    ) -> tuple[list[Notification], int]:
        cond = self._scope_condition(user_id, include_broadcast=include_broadcast)
        items = list(
            self.db.scalars(
                select(Notification).where(cond).order_by(desc(Notification.created_at)).limit(limit)
            ).all()
        )
        unread_count = int(
            self.db.scalar(
                select(func.count(Notification.id)).where(cond, Notification.is_read.is_(False))
            )
            or 0
        )
        return items, unread_count

    def mark_read(
        self, notification_id: UUID, user_id: UUID, *, include_broadcast: bool = True
    ) -> bool:
        now = utc_now()
        result = self.db.execute(
            update(Notification)
            .where(
                Notification.id == notification_id,
                self._scope_condition(user_id, include_broadcast=include_broadcast),
                Notification.is_read.is_(False),
            )
            .values(is_read=True, read_at=now)
            .execution_options(synchronize_session=False)
        )
        self.db.flush()
        return int(result.rowcount or 0) > 0

    def mark_all_read(self, user_id: UUID, *, include_broadcast: bool = True) -> int:
        now = utc_now()
        result = self.db.execute(
            update(Notification)
            .where(
                self._scope_condition(user_id, include_broadcast=include_broadcast),
                Notification.is_read.is_(False),
            )
            .values(is_read=True, read_at=now)
            .execution_options(synchronize_session=False)
        )
        self.db.flush()
        return int(result.rowcount or 0)


class CompanySettingsRepository:
    """Data access for singleton CompanySettings."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def get(self) -> CompanySettings | None:
        return self.db.scalar(
            select(CompanySettings).order_by(CompanySettings.created_at.asc()).limit(1)
        )

    def get_or_create_default(self) -> CompanySettings:
        from sqlalchemy.exc import IntegrityError

        existing = self.get()
        if existing is not None:
            return existing
        settings_row = CompanySettings(
            is_singleton=True,
            company_name="Aerostate Lab — ASL FarmLink",
            currency="INR",
            timezone="Asia/Kolkata",
        )
        try:
            with self.db.begin_nested():
                self.db.add(settings_row)
                self.db.flush()
            return settings_row
        except IntegrityError:
            found = self.get()
            if found is None:
                raise
            return found
