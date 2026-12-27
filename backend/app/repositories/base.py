"""Generic SQLAlchemy 2.x base repository."""

from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.base import Base


class BaseRepository[ModelT: Base]:
    """Base repository providing common persistence operations."""

    def __init__(self, model: type[ModelT], db: Session) -> None:
        self.model = model
        self.db = db

    def get_by_id(self, entity_id: UUID) -> ModelT | None:
        """Fetch a single entity by primary key."""
        stmt = select(self.model).where(self.model.id == entity_id)  # type: ignore[attr-defined]
        return self.db.scalar(stmt)

    def add(self, entity: ModelT) -> ModelT:
        """Stage a new entity in the current session and flush."""
        self.db.add(entity)
        self.db.flush()
        return entity
