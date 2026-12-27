"""Pydantic schemas for user administration and invitations."""

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field

from app.schemas.auth import ScopeItem


class RoleBadgeSchema(BaseModel):
    id: UUID
    name: str
    slug: str
    category: str


class UserListItemSchema(BaseModel):
    id: UUID
    full_name: str
    email: str | None
    mobile_number: str | None
    account_category: str
    status: str
    preferred_language: str
    mfa_enabled: bool
    last_login_at: datetime | None
    created_at: datetime
    roles: list[RoleBadgeSchema]


class LoginAttemptItemSchema(BaseModel):
    id: UUID
    auth_method: str
    success: bool
    failure_reason: str | None
    ip_address: str | None
    created_at: datetime


class UserDetailResponse(BaseModel):
    id: UUID
    full_name: str
    email: str | None
    mobile_number: str | None
    account_category: str
    status: str
    preferred_language: str
    email_verified: bool
    mobile_verified: bool
    is_mfa_enforced: bool
    mfa_enabled: bool
    last_login_at: datetime | None
    created_at: datetime
    deactivated_at: datetime | None
    deactivation_reason: str | None
    organization_name: str | None = None
    branch_name: str | None = None
    department: str | None = None
    designation: str | None = None
    roles: list[RoleBadgeSchema]
    effective_permissions: list[str]
    scopes: list[ScopeItem]
    active_sessions_count: int
    recent_login_attempts: list[LoginAttemptItemSchema]


class UserLimitsResponse(BaseModel):
    max_super_admins: int
    super_admin_count: int
    remaining_super_admin_slots: int


class CreateUserRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=150)
    email: str | None = Field(default=None, max_length=255)
    mobile_number: str | None = Field(default=None, max_length=20)
    password: str = Field(min_length=8, max_length=128)
    account_category: str = Field(default="internal_staff")
    preferred_language: str = Field(default="en", pattern="^(en|hi)$")
    role_ids: list[UUID] = Field(min_length=1)
    department: str | None = Field(default=None, max_length=100)
    designation: str | None = Field(default=None, max_length=100)
    linked_customer_id: UUID | None = None
    linked_farmer_id: UUID | None = None
    linked_employee_id: UUID | None = None
    scopes: list[ScopeItem] = Field(default_factory=list)


class UserUpdateRequest(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=150)
    preferred_language: str | None = Field(default=None, pattern="^(en|hi)$")
    organization_name: str | None = Field(default=None, max_length=200)
    branch_name: str | None = Field(default=None, max_length=150)
    department: str | None = Field(default=None, max_length=100)
    designation: str | None = Field(default=None, max_length=100)


class UserStatusActionRequest(BaseModel):
    reason: str = Field(min_length=3, max_length=500)


class AssignUserRolesRequest(BaseModel):
    role_ids: list[UUID] = Field(min_length=1)


class UpdateUserScopesRequest(BaseModel):
    scopes: list[ScopeItem]


class CreateInvitationRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=150)
    email: str | None = Field(default=None, max_length=255)
    mobile_number: str | None = Field(default=None, max_length=20)
    account_category: str = Field(default="internal_staff")
    role_ids: list[UUID] = Field(min_length=1)
    scopes: list[ScopeItem] = Field(default_factory=list)


class InvitationResponse(BaseModel):
    id: UUID
    full_name: str
    email: str | None
    mobile_number: str | None
    account_category: str
    status: str
    role_ids: list[str]
    expires_at: datetime
    created_at: datetime
    accepted_at: datetime | None
    invitation_token: str | None = None
