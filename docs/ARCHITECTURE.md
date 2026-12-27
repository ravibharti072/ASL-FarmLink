# System Architecture — ASL FarmLink

## Architectural Style: Modular Monolith

ASL FarmLink uses a **modular monolith** architecture with strict internal boundaries:

- **Single Centralized Backend:** Python FastAPI (`/api/v1/...`)
- **Single Centralized Database:** PostgreSQL (SQLAlchemy 2.x + Alembic)
- **Async Task & Caching Layer:** Redis + Celery
- **Unified Web Frontend:** Next.js App Router serving role-specific portals

## Backend Request Lifecycle

```text
HTTP Request
  -> RequestIDMiddleware (correlation ID + structured logging)
  -> SecurityHeadersMiddleware
  -> CORSMiddleware
  -> FastAPI Router (validation + DI)
  -> Service Layer (business logic + transaction boundary)
  -> Repository Layer (SQLAlchemy 2.x queries)
  -> PostgreSQL / Redis
```

## Integration Boundaries

All external providers are isolated in `backend/app/integrations/` behind `Protocol` interfaces and `BaseIntegrationClient`:
- Meta WhatsApp Cloud API (`whatsapp.py`)
- Voice & IVR (`voice.py`)
- OpenAI API (`ai.py`)
- Mandi Price Data (`mandi.py`)
- Payment Gateways & Bank Payouts (`payments.py`)
- Maps & Route Optimization (`maps.py`)
- SMS & Email Notifications (`notifications.py`)

In Phase 01, all integrations are disabled by default and fail closed with `IntegrationDisabledError` (HTTP 503).
