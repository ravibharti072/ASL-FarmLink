"""Pluggable file storage adapter (local disk or S3-compatible) with magic-byte validation."""

from __future__ import annotations

import os
import re
import tempfile
from pathlib import Path
from typing import Protocol
from uuid import uuid4

from fastapi import status

from app.core.config import Settings, get_settings
from app.core.exceptions import AppException, NotFoundException, ServiceUnavailableException
from app.core.logging import get_logger

logger = get_logger(__name__)

# Strict allowlist: raster images and PDF only (blocks SVG, HTML, JS, executables).
_MIME_EXTENSION_MAP: dict[str, str] = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "application/pdf": ".pdf",
}

_SAFE_FILENAME_RE = re.compile(r"[^A-Za-z0-9._-]+")
_SAFE_KEY_PART_RE = re.compile(r"^[A-Za-z0-9._/-]+$")


class StorageBackend(Protocol):
    """Minimal storage contract for document and photo blobs."""

    backend_name: str

    def put_bytes(self, key: str, data: bytes, content_type: str) -> None: ...
    def get_bytes(self, key: str) -> bytes: ...
    def delete_key(self, key: str) -> None: ...


def detect_and_validate_mime(data: bytes, declared_mime: str | None = None) -> tuple[str, str]:
    """Validate file bytes by magic header and return (canonical_mime, extension)."""
    if not data:
        raise AppException(
            message="Uploaded file is empty.",
            code="EMPTY_FILE",
            status_code=status.HTTP_400_BAD_REQUEST,
        )

    detected: str | None = None
    if data.startswith(b"\xff\xd8\xff"):
        detected = "image/jpeg"
    elif data.startswith(b"\x89PNG\r\n\x1a\n"):
        detected = "image/png"
    elif len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        detected = "image/webp"
    elif data.startswith(b"%PDF-"):
        detected = "application/pdf"

    if detected is None:
        raise AppException(
            message="Unsupported file type. Only JPEG, PNG, WebP, and PDF files are allowed.",
            code="UNSUPPORTED_FILE_TYPE",
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
        )

    if declared_mime:
        normalized_declared = declared_mime.split(";", 1)[0].strip().lower()
        # Allow generic application/octet-stream from raw clients, otherwise require exact match
        if normalized_declared and normalized_declared not in (
            "application/octet-stream",
            detected,
            "image/jpg" if detected == "image/jpeg" else detected,
        ):
            raise AppException(
                message="File content does not match the declared content type.",
                code="MIME_MISMATCH",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

    return detected, _MIME_EXTENSION_MAP[detected]


def sanitize_filename(filename: str, fallback_ext: str) -> str:
    """Strip directory components and unsafe characters from a user-provided filename."""
    base = Path(filename.replace("\\", "/")).name.strip()
    cleaned = _SAFE_FILENAME_RE.sub("_", base).strip("._")
    if not cleaned:
        cleaned = f"document{fallback_ext}"
    elif "." not in cleaned:
        cleaned = f"{cleaned}{fallback_ext}"
    return cleaned[:200]


def generate_storage_key(entity_type: str, entity_id: str, extension: str) -> str:
    """Generate a collision-free, non-guessable relative storage key."""
    key = f"{entity_type}/{entity_id}/{uuid4().hex}{extension}"
    if not _SAFE_KEY_PART_RE.match(key) or ".." in key:
        raise AppException(
            message="Invalid storage key generated.",
            code="INVALID_STORAGE_KEY",
            status_code=status.HTTP_400_BAD_REQUEST,
        )
    return key


class LocalDiskStorageBackend:
    """Safe local filesystem storage with path-traversal protection and atomic writes."""

    backend_name = "local"

    def __init__(self, root_dir: str) -> None:
        self.root = Path(root_dir).resolve()

    def _resolve_safe(self, key: str) -> Path:
        if not key or ".." in key or key.startswith(("/", "\\")):
            raise AppException(
                message="Invalid document storage key.",
                code="INVALID_STORAGE_KEY",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        target = (self.root / key).resolve()
        if not target.is_relative_to(self.root):
            raise AppException(
                message="Invalid document storage path.",
                code="INVALID_STORAGE_KEY",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        return target

    def put_bytes(self, key: str, data: bytes, content_type: str) -> None:
        del content_type  # Stored in DB metadata
        target = self._resolve_safe(key)
        target.parent.mkdir(parents=True, exist_ok=True)
        fd, tmp_path = tempfile.mkstemp(dir=str(target.parent), prefix=".upload_")
        try:
            with os.fdopen(fd, "wb") as handle:
                handle.write(data)
            try:
                os.chmod(tmp_path, 0o600)
            except OSError:
                pass
            os.replace(tmp_path, target)
        except OSError as exc:
            if os.path.exists(tmp_path):
                os.unlink(tmp_path)
            logger.error("local_storage_write_failed", error_type=type(exc).__name__)
            raise ServiceUnavailableException(
                message="Unable to save uploaded file right now."
            ) from exc

    def get_bytes(self, key: str) -> bytes:
        target = self._resolve_safe(key)
        if not target.is_file():
            raise NotFoundException(message="Document file could not be found in storage.")
        try:
            return target.read_bytes()
        except OSError as exc:
            logger.error("local_storage_read_failed", error_type=type(exc).__name__)
            raise ServiceUnavailableException(
                message="Unable to read document file right now."
            ) from exc

    def delete_key(self, key: str) -> None:
        target = self._resolve_safe(key)
        try:
            if target.is_file():
                target.unlink()
        except OSError as exc:
            logger.warning("local_storage_delete_failed", error_type=type(exc).__name__)


class S3StorageBackend:
    """Optional S3-compatible storage backend (lazy-imports boto3 when configured)."""

    backend_name = "s3"

    def __init__(self, settings: Settings) -> None:
        if not settings.S3_BUCKET.strip():
            raise ServiceUnavailableException(
                message="S3_BUCKET is not configured for S3 file storage."
            )
        try:
            import boto3  # type: ignore[import-not-found]
        except ImportError as exc:
            raise ServiceUnavailableException(
                message="S3 storage requires the 'boto3' package to be installed."
            ) from exc

        self.bucket = settings.S3_BUCKET.strip()
        self.prefix = settings.S3_PREFIX.strip().strip("/")
        kwargs: dict[str, object] = {"region_name": settings.S3_REGION}
        if settings.S3_ENDPOINT_URL.strip():
            kwargs["endpoint_url"] = settings.S3_ENDPOINT_URL.strip()
        self.client = boto3.client("s3", **kwargs)

    def _full_key(self, key: str) -> str:
        return f"{self.prefix}/{key}" if self.prefix else key

    def put_bytes(self, key: str, data: bytes, content_type: str) -> None:
        try:
            self.client.put_object(
                Bucket=self.bucket,
                Key=self._full_key(key),
                Body=data,
                ContentType=content_type,
                ServerSideEncryption="AES256",
            )
        except Exception as exc:
            logger.error("s3_storage_write_failed", error_type=type(exc).__name__)
            raise ServiceUnavailableException(
                message="Unable to save uploaded file to cloud storage."
            ) from exc

    def get_bytes(self, key: str) -> bytes:
        try:
            resp = self.client.get_object(Bucket=self.bucket, Key=self._full_key(key))
            return bytes(resp["Body"].read())
        except Exception as exc:
            logger.warning("s3_storage_read_failed", error_type=type(exc).__name__)
            raise NotFoundException(message="Document file could not be found in storage.") from exc

    def delete_key(self, key: str) -> None:
        try:
            self.client.delete_object(Bucket=self.bucket, Key=self._full_key(key))
        except Exception as exc:
            logger.warning("s3_storage_delete_failed", error_type=type(exc).__name__)


def resolve_storage_backend(settings: Settings | None = None) -> StorageBackend:
    """Instantiate the configured storage backend."""
    cfg = settings or get_settings()
    if cfg.STORAGE_BACKEND == "s3":
        return S3StorageBackend(cfg)
    return LocalDiskStorageBackend(cfg.UPLOAD_DIR)
