"""Repository layer for document metadata records."""

from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.document import DocumentRecord


class DocumentRepository:
    """SQLAlchemy 2.x queries for document attachments."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def create(self, doc: DocumentRecord) -> DocumentRecord:
        self.db.add(doc)
        self.db.flush()
        return doc

    def get_active(self, document_id: UUID) -> DocumentRecord | None:
        return self.db.scalar(
            select(DocumentRecord).where(
                DocumentRecord.id == document_id,
                DocumentRecord.deleted_at.is_(None),
            )
        )

    def list_for_entity(
        self,
        *,
        entity_type: str,
        entity_id: UUID,
    ) -> list[DocumentRecord]:
        return list(
            self.db.scalars(
                select(DocumentRecord)
                .where(
                    DocumentRecord.entity_type == entity_type,
                    DocumentRecord.entity_id == entity_id,
                    DocumentRecord.deleted_at.is_(None),
                )
                .order_by(DocumentRecord.created_at.desc())
            ).all()
        )
