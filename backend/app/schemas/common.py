"""Standard API response, error, and pagination schemas."""

from typing import Any

from pydantic import BaseModel, Field


class ErrorDetail(BaseModel):
    """Structured error payload."""

    code: str
    message: str
    details: Any = None


class ErrorResponse(BaseModel):
    """Standardized error envelope."""

    success: bool = False
    error: ErrorDetail
    request_id: str | None = None


class APIResponse[T](BaseModel):
    """Standardized success envelope."""

    success: bool = True
    data: T
    request_id: str | None = None


class PaginationParams(BaseModel):
    """Standard pagination query parameters."""

    page: int = Field(default=1, ge=1, description="1-based page number")
    page_size: int = Field(default=20, ge=1, le=100, description="Items per page (max 100)")

    @property
    def offset(self) -> int:
        """Compute SQL offset from page and page_size."""
        return (self.page - 1) * self.page_size


class PaginatedMeta(BaseModel):
    """Pagination metadata."""

    page: int
    page_size: int
    total_items: int
    total_pages: int


class PaginatedResponse[T](BaseModel):
    """Standardized paginated response."""

    success: bool = True
    data: list[T]
    meta: PaginatedMeta
    request_id: str | None = None
