"""Central application configuration using Pydantic Settings."""

from functools import lru_cache
from typing import Literal

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore",
    )

    # Application
    APP_NAME: str = "ASL FarmLink"
    APP_ENV: Literal["development", "staging", "production", "test"] = "development"
    APP_DEBUG: bool = False
    APP_VERSION: str = "0.1.0"
    API_V1_PREFIX: str = "/api/v1"
    BUSINESS_TIMEZONE: str = "Asia/Kolkata"
    PUBLIC_APP_URL: str = "http://localhost:3000"

    # Security
    SECRET_KEY: str = Field(
        default="dev-only-change-me-in-production-use-64-char-random-string",
        min_length=16,
    )
    MFA_ENCRYPTION_KEY: str = Field(
        default="",
        description="Base64 Fernet key for encrypting TOTP secrets. Required in production.",
    )
    ALLOWED_ORIGINS: str = "http://localhost:3000,http://127.0.0.1:3000"
    ALLOWED_HOSTS: str = "localhost,127.0.0.1,backend"

    # Authentication & Sessions
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 15
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7
    SESSION_IDLE_TIMEOUT_MINUTES: int = 60
    SESSION_ABSOLUTE_LIFETIME_HOURS: int = 168
    RECENT_AUTH_WINDOW_MINUTES: int = 15
    COOKIE_SECURE: bool = False
    COOKIE_SAMESITE: Literal["lax", "strict", "none"] = "lax"

    # Passwords & Lockout
    PASSWORD_MIN_LENGTH: int = 10
    PASSWORD_MAX_LENGTH: int = 128
    PASSWORD_RESET_EXPIRE_MINUTES: int = 30
    INVITATION_EXPIRE_HOURS: int = 72
    LOGIN_MAX_FAILED_ATTEMPTS: int = 5
    LOGIN_LOCKOUT_MINUTES: int = 15

    # OTP
    OTP_PROVIDER: Literal["disabled", "sms", "whatsapp"] = "disabled"
    OTP_EXPIRE_MINUTES: int = 5
    OTP_MAX_ATTEMPTS: int = 5
    OTP_RESEND_COOLDOWN_SECONDS: int = 60

    # Database
    DATABASE_URL: str = (
        "postgresql+psycopg://farmlink_user:farmlink_dev_password@localhost:5432/asl_farmlink"
    )
    DB_POOL_SIZE: int = 10
    DB_MAX_OVERFLOW: int = 20
    DB_ECHO: bool = False

    # Redis & Celery (optional — disabled by default for single-node/RDS AWS EC2 deployment)
    REDIS_ENABLED: bool = False
    REDIS_URL: str = "redis://localhost:6379/0"
    CELERY_BROKER_URL: str = "redis://localhost:6379/1"
    CELERY_RESULT_BACKEND: str = "redis://localhost:6379/2"

    # Logging
    LOG_LEVEL: Literal["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"] = "INFO"
    LOG_FORMAT: Literal["console", "json"] = "json"

    # Integrations (all disabled by default until credentials are configured)
    WHATSAPP_API_ENABLED: bool = False
    WHATSAPP_PROVIDER: Literal["disabled", "meta"] = "disabled"
    WHATSAPP_API_BASE_URL: str = "https://graph.facebook.com/v21.0"
    WHATSAPP_PHONE_NUMBER_ID: str = ""
    WHATSAPP_ACCESS_TOKEN: str = ""
    WHATSAPP_APP_SECRET: str = ""
    WHATSAPP_WEBHOOK_VERIFY_TOKEN: str = ""
    VOICE_IVR_ENABLED: bool = False
    OPENAI_API_ENABLED: bool = False
    MANDI_DATA_ENABLED: bool = False
    PAYMENT_GATEWAY_ENABLED: bool = False
    BANK_PAYOUT_ENABLED: bool = False
    MAPS_ROUTING_ENABLED: bool = False
    NOTIFICATIONS_ENABLED: bool = False

    # Email / SMTP (used when NOTIFICATIONS_ENABLED=true and SMTP_ENABLED=true)
    SMTP_ENABLED: bool = False
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USERNAME: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM_EMAIL: str = ""
    SMTP_FROM_NAME: str = "ASL FarmLink"
    SMTP_USE_TLS: bool = True
    SMTP_USE_SSL: bool = False
    SMTP_TIMEOUT_SECONDS: int = 10

    # SMS delivery (used for OTP and transactional alerts)
    SMS_PROVIDER: Literal["disabled", "msg91", "twilio"] = "disabled"
    SMS_API_KEY: str = ""
    SMS_SENDER_ID: str = ""
    SMS_DLT_TEMPLATE_ID: str = ""
    SMS_TIMEOUT_SECONDS: int = 10
    TWILIO_ACCOUNT_SID: str = ""
    TWILIO_AUTH_TOKEN: str = ""
    TWILIO_FROM_NUMBER: str = ""

    # File Storage (POD photos & Farmer/Customer KYC documents)
    STORAGE_BACKEND: Literal["local", "s3"] = "local"
    UPLOAD_DIR: str = "./uploads"
    UPLOAD_MAX_BYTES: int = 5 * 1024 * 1024  # 5 MB
    S3_BUCKET: str = ""
    S3_REGION: str = "ap-south-1"
    S3_ENDPOINT_URL: str = ""
    S3_PREFIX: str = "farmlink"

    @property
    def cors_origins_list(self) -> list[str]:
        """Return parsed list of allowed CORS origins."""
        return [origin.strip() for origin in self.ALLOWED_ORIGINS.split(",") if origin.strip()]

    @property
    def allowed_hosts_list(self) -> list[str]:
        """Return parsed list of allowed hosts."""
        return [host.strip() for host in self.ALLOWED_HOSTS.split(",") if host.strip()]

    @property
    def is_production(self) -> bool:
        """Return True when running in production."""
        return self.APP_ENV == "production"

    @property
    def is_development(self) -> bool:
        """Return True when running in development."""
        return self.APP_ENV == "development"

    @model_validator(mode="after")
    def validate_production_security(self) -> "Settings":
        """Enforce strict security defaults in production."""
        if self.APP_ENV == "production":
            if "dev-only" in self.SECRET_KEY or len(self.SECRET_KEY) < 32:
                raise ValueError(
                    "Production requires a strong SECRET_KEY (>= 32 chars, non-default)."
                )
            if not self.MFA_ENCRYPTION_KEY:
                raise ValueError("Production requires an explicit MFA_ENCRYPTION_KEY.")
            if self.APP_DEBUG:
                raise ValueError("APP_DEBUG must be false in production.")
            if "*" in self.cors_origins_list:
                raise ValueError("Wildcard CORS origins are not allowed in production.")
            if not self.COOKIE_SECURE:
                raise ValueError("COOKIE_SECURE must be true in production.")
            if self.WHATSAPP_API_ENABLED and self.WHATSAPP_PROVIDER == "meta":
                if not self.WHATSAPP_APP_SECRET:
                    raise ValueError(
                        "Production requires WHATSAPP_APP_SECRET when Meta WhatsApp is enabled."
                    )
                if not self.WHATSAPP_WEBHOOK_VERIFY_TOKEN:
                    raise ValueError(
                        "Production requires WHATSAPP_WEBHOOK_VERIFY_TOKEN "
                        "when Meta WhatsApp is enabled."
                    )
            if self.NOTIFICATIONS_ENABLED:
                has_smtp = bool(self.SMTP_ENABLED and self.SMTP_HOST and self.SMTP_FROM_EMAIL)
                has_msg91 = bool(self.SMS_PROVIDER == "msg91" and self.SMS_API_KEY)
                has_twilio = bool(
                    self.SMS_PROVIDER == "twilio"
                    and self.TWILIO_ACCOUNT_SID
                    and self.TWILIO_AUTH_TOKEN
                    and self.TWILIO_FROM_NUMBER
                )
                if not (has_smtp or has_msg91 or has_twilio):
                    raise ValueError(
                        "Production requires SMTP or SMS credentials when "
                        "NOTIFICATIONS_ENABLED=true."
                    )
            if self.OTP_PROVIDER == "sms":
                if self.SMS_PROVIDER == "msg91" and not self.SMS_API_KEY:
                    raise ValueError("SMS_API_KEY is required when OTP_PROVIDER=sms (msg91).")
                if self.SMS_PROVIDER == "twilio" and not (
                    self.TWILIO_ACCOUNT_SID
                    and self.TWILIO_AUTH_TOKEN
                    and self.TWILIO_FROM_NUMBER
                ):
                    raise ValueError(
                        "Twilio credentials are required when OTP_PROVIDER=sms (twilio)."
                    )
                if self.SMS_PROVIDER == "disabled":
                    raise ValueError("SMS_PROVIDER must be configured when OTP_PROVIDER=sms.")
        return self


@lru_cache
def get_settings() -> Settings:
    """Return cached application settings instance."""
    return Settings()
