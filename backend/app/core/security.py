"""Cryptographic utilities, password policy, token hashing, MFA encryption, and JWT helpers."""

import base64
import hashlib
import hmac
import secrets
from datetime import timedelta
from enum import StrEnum
from typing import Any
from uuid import UUID

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
from cryptography.fernet import Fernet

from app.core.config import Settings, get_settings
from app.utils.datetime import utc_now


class UserRole(StrEnum):
    """System-defined role slugs (custom roles can be created dynamically in DB)."""

    SUPER_ADMIN = "super_admin"
    OPERATIONS_MANAGER = "operations_manager"
    PROCUREMENT_MANAGER = "procurement_manager"
    SALES_MANAGER = "sales_manager"
    SALES_EXECUTIVE = "sales_executive"
    WAREHOUSE_MANAGER = "warehouse_manager"
    WAREHOUSE_STAFF = "warehouse_staff"
    QUALITY_CONTROL_OFFICER = "quality_control_officer"
    LOGISTICS_MANAGER = "logistics_manager"
    ACCOUNTANT = "accountant"
    SUPPORT_EXECUTIVE = "support_executive"
    CUSTOMER = "customer"
    FARMER = "farmer"
    DRIVER = "driver"


SECURITY_HEADERS: dict[str, str] = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "geolocation=(), microphone=(), camera=()",
    "X-XSS-Protection": "0",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
}

_password_hasher = PasswordHasher(
    time_cost=3,
    memory_cost=65536,
    parallelism=4,
    hash_len=32,
    salt_len=16,
)

COMMON_WEAK_PASSWORDS = frozenset(
    {
        "password",
        "password123",
        "1234567890",
        "qwerty12345",
        "admin12345",
        "letmein123",
        "welcome123",
        "farmlink123",
        "aerostate123",
        "iloveyou123",
        "changeme123",
    }
)


def hash_password(plain_password: str) -> str:
    """Hash a password or recovery code using Argon2id."""
    return _password_hasher.hash(plain_password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verify a plaintext password or recovery code against an Argon2id hash."""
    try:
        return _password_hasher.verify(hashed_password, plain_password)
    except (VerifyMismatchError, InvalidHashError, VerificationError):
        return False


def validate_password_strength(password: str, settings: Settings | None = None) -> list[str]:
    """Return a list of policy violations for a candidate password."""
    cfg = settings or get_settings()
    errors: list[str] = []
    if len(password) < cfg.PASSWORD_MIN_LENGTH:
        errors.append(f"Password must be at least {cfg.PASSWORD_MIN_LENGTH} characters long.")
    if len(password) > cfg.PASSWORD_MAX_LENGTH:
        errors.append(f"Password must not exceed {cfg.PASSWORD_MAX_LENGTH} characters.")
    if password.lower() in COMMON_WEAK_PASSWORDS:
        errors.append("Password is too common and easily guessed.")
    if not any(ch.isalpha() for ch in password):
        errors.append("Password must contain at least one letter.")
    if not any(ch.isdigit() for ch in password):
        errors.append("Password must contain at least one digit.")
    return errors


def generate_opaque_token(nbytes: int = 32) -> str:
    """Generate a URL-safe cryptographically random token."""
    return secrets.token_urlsafe(nbytes)


def generate_numeric_otp(length: int = 6) -> str:
    """Generate a cryptographically random numeric OTP."""
    return "".join(str(secrets.randbelow(10)) for _ in range(length))


def hash_secret_token(raw_token: str, settings: Settings | None = None) -> str:
    """Hash an opaque token or OTP with HMAC-SHA256 keyed by SECRET_KEY."""
    cfg = settings or get_settings()
    return hmac.new(
        cfg.SECRET_KEY.encode("utf-8"),
        raw_token.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


def verify_secret_token(
    raw_token: str, expected_hash: str, settings: Settings | None = None
) -> bool:
    """Constant-time verification of a raw token/OTP against its HMAC-SHA256 digest."""
    computed = hash_secret_token(raw_token, settings=settings)
    return hmac.compare_digest(computed, expected_hash)


def _get_fernet(settings: Settings | None = None) -> Fernet:
    """Build a Fernet instance from MFA_ENCRYPTION_KEY or a deterministic non-prod derivation."""
    cfg = settings or get_settings()
    if cfg.MFA_ENCRYPTION_KEY:
        key_bytes = cfg.MFA_ENCRYPTION_KEY.encode("utf-8")
    else:
        # Non-production fallback derived from SECRET_KEY (production enforces MFA_ENCRYPTION_KEY)
        digest = hashlib.sha256(f"mfa:{cfg.SECRET_KEY}".encode()).digest()
        key_bytes = base64.urlsafe_b64encode(digest)
    return Fernet(key_bytes)


def encrypt_mfa_secret(plain_secret: str, settings: Settings | None = None) -> str:
    """Encrypt a TOTP secret for database storage."""
    return _get_fernet(settings).encrypt(plain_secret.encode("utf-8")).decode("utf-8")


def decrypt_mfa_secret(encrypted_secret: str, settings: Settings | None = None) -> str:
    """Decrypt a stored TOTP secret."""
    return _get_fernet(settings).decrypt(encrypted_secret.encode("utf-8")).decode("utf-8")


def create_access_token(
    *,
    user_id: UUID,
    session_id: UUID,
    mfa_verified: bool,
    settings: Settings | None = None,
) -> str:
    """Create a short-lived signed JWT access token bound to a server-side session."""
    cfg = settings or get_settings()
    now = utc_now()
    payload: dict[str, Any] = {
        "sub": str(user_id),
        "sid": str(session_id),
        "mfa": mfa_verified,
        "jti": secrets.token_hex(16),
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=cfg.ACCESS_TOKEN_EXPIRE_MINUTES)).timestamp()),
        "type": "access",
    }
    return jwt.encode(payload, cfg.SECRET_KEY, algorithm="HS256")


def decode_access_token(token: str, settings: Settings | None = None) -> dict[str, Any]:
    """Decode and validate a JWT access token."""
    cfg = settings or get_settings()
    payload = jwt.decode(token, cfg.SECRET_KEY, algorithms=["HS256"])
    if payload.get("type") != "access":
        raise jwt.InvalidTokenError("Invalid token type.")
    return payload


def normalize_email(email: str | None) -> str | None:
    """Normalize an email address to trimmed lowercase."""
    if not email:
        return None
    cleaned = email.strip().lower()
    return cleaned or None


def normalize_mobile(mobile: str | None) -> str | None:
    """Normalize an Indian or E.164 mobile number."""
    if not mobile:
        return None
    digits = "".join(ch for ch in mobile.strip() if ch.isdigit() or ch == "+")
    if not digits:
        return None
    if len(digits) == 10 and digits.isdigit():
        return f"+91{digits}"
    if len(digits) == 11 and digits.startswith("0") and digits.isdigit():
        return f"+91{digits[1:]}"
    if not digits.startswith("+") and len(digits) >= 11:
        return f"+{digits}"
    return digits


def escape_like(value: str) -> str:
    """Escape SQL LIKE wildcard characters so user input is matched literally."""
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def is_safe_url(value: str | None) -> bool:
    """Return True if URL is empty, a relative single-slash path, or http(s) URL."""
    if not value:
        return True
    cleaned = value.strip()
    if any(ch in cleaned for ch in ("\r", "\n", "\t", "\x00")):
        return False
    if cleaned.startswith("/"):
        return not cleaned.startswith("//") and "\\" not in cleaned
    lowered = cleaned.lower()
    return lowered.startswith("https://") or lowered.startswith("http://")
