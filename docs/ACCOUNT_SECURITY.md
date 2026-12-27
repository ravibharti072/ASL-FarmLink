# Account Security — ASL FarmLink

## Password Policy
- **Hashing:** Argon2id (`time_cost=3`, `memory_cost=65536`, `parallelism=4`).
- **Complexity:** Minimum 10 characters (up to 128 for passphrases), requires at least one letter and one digit, and rejects common weak passwords.
- **Lockout:** 5 consecutive failed logins trigger a temporary lockout (`LOGIN_LOCKOUT_MINUTES=15`), recorded as a `SecurityEvent`.
- **Password Reset:** Single-use expiring HMAC-SHA256 tokens (`PASSWORD_RESET_EXPIRE_MINUTES=30`), rate-limited, generic response to prevent enumeration, revokes all active sessions upon completion.

## Multi-Factor Authentication (TOTP)
- **Mandatory:** Enforced for `super_admin` and any user with `is_mfa_enforced=true`.
- **Secret Storage:** Encrypted at rest using Fernet (`MFA_ENCRYPTION_KEY`).
- **Replay Protection:** `MFACredential.last_used_timestep` rejects reuse of a previously accepted TOTP timestep.
- **Recovery Codes:** 10 single-use codes generated on activation, stored as Argon2id hashes.
- **Recent Authentication:** Sensitive actions (`change-password`, `mfa/disable`) require authentication or MFA verification within `RECENT_AUTH_WINDOW_MINUTES` (default 15 minutes).
