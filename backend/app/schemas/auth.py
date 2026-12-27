"""Pydantic schemas for authentication, OTP, MFA, sessions, and invitations."""

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field


class LoginRequest(BaseModel):
    identifier: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=1, max_length=128)


class OTPRequestSchema(BaseModel):
    identifier: str = Field(min_length=6, max_length=255)
    purpose: str = Field(default="login")
    channel: str | None = Field(default=None)


class OTPVerifySchema(BaseModel):
    identifier: str = Field(min_length=6, max_length=255)
    otp_code: str = Field(min_length=4, max_length=10)


class ForgotPasswordRequest(BaseModel):
    identifier: str = Field(min_length=3, max_length=255)


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=16, max_length=256)
    new_password: str = Field(min_length=10, max_length=128)


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=10, max_length=128)


class MFASetupResponse(BaseModel):
    secret: str
    provisioning_uri: str


class MFACodeRequest(BaseModel):
    code: str = Field(min_length=6, max_length=20)


class MFAActivateResponse(BaseModel):
    recovery_codes: list[str]
    message: str


class AcceptInvitationRequest(BaseModel):
    token: str = Field(min_length=16, max_length=256)
    password: str = Field(min_length=10, max_length=128)
    preferred_language: str = Field(default="en", pattern="^(en|hi)$")


class RefreshTokenRequest(BaseModel):
    refresh_token: str | None = None


class ScopeItem(BaseModel):
    scope_type: str = Field(min_length=1, max_length=40)
    scope_id: str = Field(min_length=1, max_length=64)


class AuthenticatedUserSummary(BaseModel):
    id: UUID
    full_name: str
    email: str | None = None
    mobile_number: str | None = None
    account_category: str
    status: str
    preferred_language: str
    email_verified: bool
    mobile_verified: bool
    is_mfa_enforced: bool
    mfa_enabled: bool
    mfa_verified: bool
    roles: list[str]
    permissions: list[str]
    scopes: list[ScopeItem]


class AuthLoginResponse(BaseModel):
    user: AuthenticatedUserSummary
    mfa_required: bool
    mfa_enrollment_required: bool
    access_token: str
    csrf_token: str


class SessionItemResponse(BaseModel):
    id: UUID
    device_info: str | None
    ip_address: str | None
    mfa_verified: bool
    is_current: bool
    created_at: datetime
    last_active_at: datetime
    expires_at: datetime
