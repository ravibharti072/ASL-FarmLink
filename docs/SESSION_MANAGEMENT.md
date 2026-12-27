# Session Management — ASL FarmLink

## Hybrid Server-Managed Session + HttpOnly Cookie Architecture

- Every login creates a row in `user_sessions` with HMAC-SHA256 hashed session and refresh tokens.
- Browsers receive `HttpOnly`, `SameSite=Lax` (`Secure=true` in production) cookies:
  - `asl_access_token` (short-lived 15-minute JWT bound to `sid`)
  - `asl_refresh_token` (scoped to `/api/v1/auth`)
  - `asl_csrf_token` (double-submit CSRF token validated via `X-CSRF-Token` header on state-changing cookie requests)
- **Immediate Revocation:** Every authenticated request validates both JWT signature and `user_sessions` state (`revoked_at IS NULL`, `expires_at > now`, `idle_expires_at > now`) plus `user.status == "active"`.
- **Refresh Token Rotation & Reuse Detection:** `POST /api/v1/auth/refresh` rotates `refresh_token_hash` and stores `previous_refresh_token_hash`. Replaying an old refresh token immediately revokes the entire session and logs a `critical` `SecurityEvent`.
- **Automatic Invalidation:** Password reset, account suspension, and account deactivation immediately revoke all active user sessions.
