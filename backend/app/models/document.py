"""Document and POD photo attachment metadata model."""

import uuid
from datetime import datetime
from enum import StrEnum

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, Integer, String
from sqlalchemy import Uuid as UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class DocumentEntityType(StrEnum):
    """Supported parent entity types for uploaded files."""

    FARMER = "farmer"
    CUSTOMER = "customer"
    DELIVERY_STOP = "delivery_stop"


class DocumentType(StrEnum):
    """Supported KYC and POD document categories."""

    POD_PHOTO = "pod_photo"
    FSSAI = "fssai"
    GST_CERTIFICATE = "gst_certificate"
    PAN = "pan"
    AADHAAR = "aadhaar"
    BANK_PROOF = "bank_proof"
    OTHER = "other"


class DocumentRecord(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Stored metadata for an uploaded POD photo or KYC document blob."""

    __tablename__ = "documents"
    __table_args__ = (
        CheckConstraint(
            "entity_type IN ('farmer', 'customer', 'delivery_stop')",
            name="ck_documents_entity_type_valid",
        ),
        CheckConstraint(
            "doc_type IN ('pod_photo', 'fssai', 'gst_certificate', "
            "'pan', 'aadhaar', 'bank_proof', 'other')",
            name="ck_documents_doc_type_valid",
        ),
        CheckConstraint("file_size > 0", name="ck_documents_file_size_positive"),
        Index("ix_documents_entity_lookup", "entity_type", "entity_id"),
    )

    entity_type: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    entity_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False, index=True)
    doc_type: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    original_filename: Mapped[str] = mapped_column(String(255), nullable=False)
    content_type: Mapped[str] = mapped_column(String(100), nullable=False)
    file_size: Mapped[int] = mapped_column(Integer, nullable=False)
    sha256_checksum: Mapped[str] = mapped_column(String(64), nullable=False)
    storage_backend: Mapped[str] = mapped_column(String(24), nullable=False, default="local")
    storage_key: Mapped[str] = mapped_column(String(500), nullable=False, unique=True)
    notes: Mapped[str | None] = mapped_column(String(300), nullable=True)
    uploaded_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    deleted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True, index=True
    )
