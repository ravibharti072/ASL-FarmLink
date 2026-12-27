# Authentication & RBAC API Reference — ASL FarmLink

Base prefix: `/api/v1`

## Authentication (`/auth`)
- `POST /auth/login` — Email/mobile + password login
- `POST /auth/otp/request` — Request OTP challenge
- `POST /auth/otp/verify` — Verify OTP and sign in
- `POST /auth/refresh` — Rotate refresh token and issue new access token
- `GET /auth/me` — Current authenticated user, roles, permissions, and scopes
- `POST /auth/logout` — Revoke current session and clear cookies
- `POST /auth/logout-all` — Revoke all active sessions for current user
- `GET /auth/sessions` — List active sessions for current user
- `DELETE /auth/sessions/{session_id}` — Revoke a specific device session
- `POST /auth/forgot-password` — Initiate password reset (enumeration-safe)
- `POST /auth/reset-password` — Complete password reset with single-use token
- `POST /auth/change-password` — Change password (requires recent auth)
- `POST /auth/mfa/setup` — Generate TOTP secret and `otpauth://` URI
- `POST /auth/mfa/activate` — Verify initial TOTP code and receive 10 recovery codes
- `POST /auth/mfa/verify` — Verify TOTP or single-use recovery code
- `POST /auth/mfa/disable` — Disable MFA (blocked if `is_mfa_enforced=true`)
- `POST /auth/invitations/accept` — Accept staff invitation and activate account

## User Administration (`/users`)
- `GET /users` (`users.read`)
- `GET /users/invitations` (`users.read`)
- `POST /users/invitations` (`users.create`)
- `POST /users/invitations/{invitation_id}/revoke` (`users.create`)
- `GET /users/{user_id}` (`users.read`)
- `PATCH /users/{user_id}` (`users.update`)
- `POST /users/{user_id}/activate` (`users.update`)
- `POST /users/{user_id}/suspend` (`users.deactivate`)
- `POST /users/{user_id}/deactivate` (`users.deactivate`)
- `GET /users/{user_id}/roles` (`users.read`)
- `PUT /users/{user_id}/roles` (`roles.assign`)
- `PUT /users/{user_id}/scopes` (`users.update`)
- `POST /users/{user_id}/sessions/revoke` (`users.sessions.revoke`)

## Roles, Permissions & Security (`/roles`, `/permissions`, `/audit-logs`, `/security-events`)
- `GET /roles` (`roles.read`), `POST /roles` (`roles.create`), `GET /roles/{role_id}` (`roles.read`), `PATCH /roles/{role_id}` (`roles.update`), `PUT /roles/{role_id}/permissions` (`roles.update`)
- `GET /permissions` (`permissions.read`)
- `GET /audit-logs` (`audit_logs.read`)
- `GET /security-events` (`security_events.read`)
