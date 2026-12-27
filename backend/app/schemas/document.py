"""Pydantic schemas for POD photos and KYC document uploads."""

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict

from app.models.document import DocumentEntityType, DocumentType


class DocumentResponse(BaseModel):
    """API response metadata for an uploaded document."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    entity_type: DocumentEntityType
    entity_id: UUID
    doc_type: DocumentType
    original_filename: str
    content_type: str
    file_size: int
    sha256_checksum: str
    storage_backend: str
    notes: str | None = None
    uploaded_by_user_id: UUID | None = None
    created_at: datetime
    download_url: str
