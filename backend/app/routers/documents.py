"""Router for POD delivery photos and Farmer/Customer KYC document uploads."""

from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, Response, status
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.exceptions import AppException
from app.dependencies.auth import require_authenticated_actor
from app.dependencies.db import get_db_session
from app.models.document import DocumentEntityType, DocumentRecord, DocumentType
from app.schemas.document import DocumentResponse
from app.services.authorization_service import AuthenticatedActor
from app.services.document_service import DocumentService

router = APIRouter(prefix="/documents", tags=["documents"])


def _to_response(record: DocumentRecord) -> DocumentResponse:
    return DocumentResponse(
        id=record.id,
        entity_type=DocumentEntityType(record.entity_type),
        entity_id=record.entity_id,
        doc_type=DocumentType(record.doc_type),
        original_filename=record.original_filename,
        content_type=record.content_type,
        file_size=record.file_size,
        sha256_checksum=record.sha256_checksum,
        storage_backend=record.storage_backend,
        notes=record.notes,
        uploaded_by_user_id=record.uploaded_by_user_id,
        created_at=record.created_at,
        download_url=f"/api/v1/documents/{record.id}/download",
    )


@router.get("", response_model=list[DocumentResponse])
def list_documents(
    entity_type: DocumentEntityType = Query(...),
    entity_id: UUID = Query(...),
    actor: AuthenticatedActor = Depends(require_authenticated_actor),
    db: Session = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> list[DocumentResponse]:
    docs = DocumentService(db, settings=settings).list_documents(
        entity_type=entity_type,
        entity_id=entity_id,
        actor=actor,
    )
    return [_to_response(d) for d in docs]


@router.post("/upload", response_model=DocumentResponse, status_code=status.HTTP_201_CREATED)
async def upload_document(
    request: Request,
    entity_type: DocumentEntityType = Query(...),
    entity_id: UUID = Query(...),
    doc_type: DocumentType = Query(...),
    filename: str = Query(..., min_length=1, max_length=255),
    notes: str | None = Query(default=None, max_length=300),
    actor: AuthenticatedActor = Depends(require_authenticated_actor),
    db: Session = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> DocumentResponse:
    """Upload raw binary bytes (JPEG, PNG, WebP, or PDF) with streaming size cap."""
    max_bytes = settings.UPLOAD_MAX_BYTES
    limit_label = (
        f"{max_bytes // (1024 * 1024)} MB" if max_bytes >= 1024 * 1024 else f"{max_bytes} bytes"
    )
    content_length = request.headers.get("content-length")
    if content_length:
        try:
            if int(content_length) > max_bytes:
                raise AppException(
                    message=f"File exceeds maximum allowed size of {limit_label}.",
                    code="FILE_TOO_LARGE",
                    status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                )
        except ValueError:
            pass

    chunks: list[bytes] = []
    total = 0
    async for chunk in request.stream():
        total += len(chunk)
        if total > max_bytes:
            raise AppException(
                message=f"File exceeds maximum allowed size of {limit_label}.",
                code="FILE_TOO_LARGE",
                status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            )
        chunks.append(chunk)

    record = DocumentService(db, settings=settings).upload_document(
        entity_type=entity_type,
        entity_id=entity_id,
        doc_type=doc_type,
        filename=filename,
        data=b"".join(chunks),
        declared_content_type=request.headers.get("content-type"),
        notes=notes,
        actor=actor,
        ip_address=request.client.host if request.client else None,
    )
    return _to_response(record)


@router.get("/{document_id}/download")
def download_document(
    document_id: UUID,
    inline: bool = Query(default=False),
    actor: AuthenticatedActor = Depends(require_authenticated_actor),
    db: Session = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> Response:
    record, data = DocumentService(db, settings=settings).download_document(
        document_id=document_id,
        actor=actor,
    )
    is_image = record.content_type.startswith("image/")
    disposition = "inline" if (inline and is_image) else "attachment"
    safe_name = record.original_filename.replace('"', "")
    return Response(
        content=data,
        media_type=record.content_type,
        headers={
            "Content-Disposition": f'{disposition}; filename="{safe_name}"',
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, max-age=300",
        },
    )


@router.delete("/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_document(
    document_id: UUID,
    request: Request,
    actor: AuthenticatedActor = Depends(require_authenticated_actor),
    db: Session = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> Response:
    DocumentService(db, settings=settings).delete_document(
        document_id=document_id,
        actor=actor,
        ip_address=request.client.host if request.client else None,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
