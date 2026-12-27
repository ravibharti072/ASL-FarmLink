"""Service layer for POD delivery photos and Farmer/Customer KYC document uploads."""

from __future__ import annotations

import hashlib
from uuid import UUID

from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.exceptions import ForbiddenException, NotFoundException
from app.core.storage import (
    StorageBackend,
    detect_and_validate_mime,
    generate_storage_key,
    resolve_storage_backend,
    sanitize_filename,
)
from app.models.document import DocumentEntityType, DocumentRecord, DocumentType
from app.repositories.customer_repo import CustomerRepository
from app.repositories.document_repo import DocumentRepository
from app.repositories.farmer_repo import FarmerRepository
from app.repositories.logistics_repo import LogisticsRepository
from app.services.audit_service import AuditService
from app.services.authorization_service import AuthenticatedActor, AuthorizationPolicyService
from app.utils.datetime import utc_now


class DocumentService:
    """Enforces RBAC, object-level ownership, magic-byte validation, and audit logging."""

    def __init__(
        self,
        db: Session,
        settings: Settings | None = None,
        storage: StorageBackend | None = None,
    ) -> None:
        self.db = db
        self.settings = settings or get_settings()
        self.repo = DocumentRepository(db)
        self.audit = AuditService(db)
        self.storage = storage or resolve_storage_backend(self.settings)

    def _check_access(
        self,
        actor: AuthenticatedActor,
        entity_type: str,
        entity_id: UUID,
        *,
        write: bool,
    ) -> None:
        is_internal = AuthorizationPolicyService.is_internal_actor(actor)

        if entity_type == DocumentEntityType.FARMER.value:
            required = "farmers.update" if write else "farmers.read"
            if not (is_internal and actor.has_permission(required)):
                raise ForbiddenException(
                    message="You do not have permission to access this farmer's documents."
                )
            if FarmerRepository(self.db).get_by_id(entity_id) is None:
                raise NotFoundException(message="Farmer not found.")
            return

        if entity_type == DocumentEntityType.CUSTOMER.value:
            required = "customers.update" if write else "customers.read"
            if not (is_internal and actor.has_permission(required)):
                raise ForbiddenException(
                    message="You do not have permission to access this customer's documents."
                )
            if CustomerRepository(self.db).get_by_id(entity_id) is None:
                raise NotFoundException(message="Customer not found.")
            return

        if entity_type == DocumentEntityType.DELIVERY_STOP.value:
            stop = LogisticsRepository(self.db).get_stop(entity_id)
            if stop is None:
                raise NotFoundException(message="Delivery stop not found.")
            if is_internal and actor.has_permission("logistics.manage"):
                return
            is_assigned_driver = (
                stop.route is not None
                and stop.route.driver_user_id == actor.user.id
                and actor.has_permission("deliveries.update")
            )
            if is_assigned_driver:
                return
            raise ForbiddenException(
                message="You do not have permission to access this delivery stop's POD photos."
            )

        raise ForbiddenException(message="Unsupported document entity type.")

    def list_documents(
        self,
        *,
        entity_type: DocumentEntityType,
        entity_id: UUID,
        actor: AuthenticatedActor,
    ) -> list[DocumentRecord]:
        self._check_access(actor, entity_type.value, entity_id, write=False)
        return self.repo.list_for_entity(entity_type=entity_type.value, entity_id=entity_id)

    def upload_document(
        self,
        *,
        entity_type: DocumentEntityType,
        entity_id: UUID,
        doc_type: DocumentType,
        filename: str,
        data: bytes,
        declared_content_type: str | None,
        notes: str | None,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> DocumentRecord:
        self._check_access(actor, entity_type.value, entity_id, write=True)

        canonical_mime, extension = detect_and_validate_mime(data, declared_content_type)
        safe_name = sanitize_filename(filename, extension)
        storage_key = generate_storage_key(entity_type.value, str(entity_id), extension)
        checksum = hashlib.sha256(data).hexdigest()

        self.storage.put_bytes(storage_key, data, canonical_mime)
        try:
            record = DocumentRecord(
                entity_type=entity_type.value,
                entity_id=entity_id,
                doc_type=doc_type.value,
                original_filename=safe_name,
                content_type=canonical_mime,
                file_size=len(data),
                sha256_checksum=checksum,
                storage_backend=self.storage.backend_name,
                storage_key=storage_key,
                notes=notes.strip()[:300] if notes and notes.strip() else None,
                uploaded_by_user_id=actor.user.id,
            )
            self.repo.create(record)
            self.audit.log_action(
                actor_id=actor.user.id,
                target_entity_type="document",
                target_entity_id=record.id,
                action="document.uploaded",
                ip_address=ip_address,
                details={
                    "entity_type": entity_type.value,
                    "entity_id": str(entity_id),
                    "doc_type": doc_type.value,
                    "file_size": len(data),
                    "content_type": canonical_mime,
                },
            )
            self.db.commit()
            self.db.refresh(record)
            return record
        except Exception:
            self.db.rollback()
            self.storage.delete_key(storage_key)
            raise

    def download_document(
        self,
        *,
        document_id: UUID,
        actor: AuthenticatedActor,
    ) -> tuple[DocumentRecord, bytes]:
        record = self.repo.get_active(document_id)
        if record is None:
            raise NotFoundException(message="Document not found.")
        self._check_access(actor, record.entity_type, record.entity_id, write=False)
        blob = self.storage.get_bytes(record.storage_key)
        return record, blob

    def delete_document(
        self,
        *,
        document_id: UUID,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> None:
        record = self.repo.get_active(document_id)
        if record is None:
            raise NotFoundException(message="Document not found.")
        self._check_access(actor, record.entity_type, record.entity_id, write=True)

        # Drivers may only delete POD photos they personally uploaded
        if (
            record.entity_type == DocumentEntityType.DELIVERY_STOP.value
            and not AuthorizationPolicyService.is_internal_actor(actor)
            and record.uploaded_by_user_id != actor.user.id
        ):
            raise ForbiddenException(message="You can only delete POD photos you uploaded.")

        record.deleted_at = utc_now()
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="document",
            target_entity_id=record.id,
            action="document.deleted",
            ip_address=ip_address,
            details={
                "entity_type": record.entity_type,
                "entity_id": str(record.entity_id),
                "doc_type": record.doc_type,
            },
        )
        self.db.commit()
        self.storage.delete_key(record.storage_key)
