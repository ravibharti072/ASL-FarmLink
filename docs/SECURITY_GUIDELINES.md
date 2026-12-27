# Security Guidelines — ASL FarmLink

## Phase 01 Security Baseline

1. **Environment-Based Secrets:** All secrets (`SECRET_KEY`, `DATABASE_URL`, `REDIS_URL`) are loaded from environment variables via Pydantic `Settings`. Production mode fails startup if `SECRET_KEY` is weak/default, `APP_DEBUG=true`, or wildcard CORS (`*`) is configured.
2. **Security Headers:** `SecurityHeadersMiddleware` injects `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, and `X-XSS-Protection: 0`.
3. **Restricted CORS:** Explicitly configured via `ALLOWED_ORIGINS` with restricted HTTP methods and headers.
4. **Structured Log Redaction:** `redact_sensitive_processor` in `app/core/logging.py` recursively masks `password`, `secret`, `token`, `authorization`, `api_key`, `otp`, `pin`, `cvv`, and `bank_account` fields.
5. **Safe Exception Responses:** Unhandled exceptions return a generic `INTERNAL_SERVER_ERROR` message without stack traces or internal details.
6. **Fail-Closed Auth & Integrations:** Phase 02 RBAC dependencies (`require_authenticated_actor`, `require_roles`) and all external integration stubs fail closed until explicitly implemented and enabled.
7. **Dependency Auditing:** Run `pip-audit -r requirements.txt` and `npm audit` regularly.
