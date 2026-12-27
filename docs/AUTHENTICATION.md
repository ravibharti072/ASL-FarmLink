# Authentication Architecture — ASL FarmLink

## Identity Separation

ASL FarmLink separates **authentication identities** (`users`, `user_identities`, `user_profiles`) from future **business entities** (`farmers`, `customers`, `drivers`, `staff`). A farmer may exist in procurement workflows without a login account, and multiple authorized users can belong to one commercial customer organization.

## Supported Authentication Methods

| User Category | Primary Methods | Notes |
| --- | --- | --- |
| **Platform Admin (`super_admin`)** | Email/Mobile + Password + Mandatory TOTP MFA | Bootstrapped via `python -m app.cli bootstrap-super-admin` |
| **Internal Staff** | Email/Mobile + Password + Optional/Policy MFA | Onboarded via single-use invitation tokens |
| **Commercial Customer** | Email/Mobile + Password or Mobile OTP | Scoped to `customer_org` / `customer_branch` |
| **Farmer** | Mobile OTP (Optional Password) | Hindi & English large-control UI; login is optional |
| **Driver** | Mobile OTP or Staff-Issued Password | Controlled onboarding; no public registration |

## OTP Provider Architecture

- Implemented in `backend/app/services/otp_service.py` via `OTPDeliveryProvider`.
- **Production Safety:** `OTP_PROVIDER=mock` is rejected at startup in `production`. Real SMS (`sms`) and WhatsApp (`whatsapp`) providers fail closed (`503 Service Unavailable`) until valid provider credentials are configured.
- **Security Controls:** 6-digit CSPRNG OTP, HMAC-SHA256 keyed storage, 5-minute expiry, max 5 attempts, 60-second resend cooldown, per-identifier/IP rate limiting, and atomic single-use consumption.
