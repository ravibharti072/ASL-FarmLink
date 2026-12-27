"""Pydantic schemas for roles, permissions, audit logs, and security events."""

from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, Field


class PermissionItemSchema(BaseModel):
    id: UUID
    code: str
    name: str
    group_name: str
    description: str | None
    is_high_risk: bool
    is_active_module: bool


class RoleItemSchema(BaseModel):
    id: UUID
    name: str
    slug: str
    description: str | None
    category: str
    is_system: bool
    is_active: bool
    user_count: int
    permissions: list[PermissionItemSchema]


class CreateRoleRequest(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    slug: str = Field(min_length=2, max_length=80)
    description: str | None = Field(default=None, max_length=500)
    category: str = Field(default="internal_staff")
    permission_codes: list[str] = Field(default_factory=list)


class UpdateRoleRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=100)
    description: str | None = Field(default=None, max_length=500)
    is_active: bool | None = None


class UpdateRolePermissionsRequest(BaseModel):
    permission_codes: list[str]


class AuditLogItemSchema(BaseModel):
    id: UUID
    actor_id: UUID | None
    target_entity_type: str
    target_entity_id: str | None
    action: str
    result: str
    request_id: str | None
    ip_address: str | None
    details: dict[str, Any]
    created_at: datetime


class SecurityEventItemSchema(BaseModel):
    id: UUID
    user_id: UUID | None
    event_type: str
    severity: str
    ip_address: str | None
    request_id: str | None
    metadata_json: dict[str, Any]
    created_at: datetime
