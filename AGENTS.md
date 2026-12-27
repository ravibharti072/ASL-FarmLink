# AGENTS.md — Persistent Engineering Instructions

This file defines mandatory conventions for all coding agents and engineers working on **ASL FarmLink** (Aerostate Lab).

## 1. Product & Architectural Principles

- **Managed B2B Supply Chain:** ASL FarmLink is a managed procurement and distribution platform, not an open peer-to-peer marketplace.
- **Modular Monolith:** All portals (Super Admin ERP, Staff/Operations, Warehouse, Customer, Farmer, Driver, WhatsApp, Voice/IVR, AI Automation) share one centralized FastAPI backend and one PostgreSQL database. Never create separate databases per portal.
- **Incremental Vertical Slices:** Every new business module must be delivered with its SQLAlchemy model, Alembic migration, Pydantic schemas, repository, service, router, frontend UI, validation, and tests together.

## 2. Backend Coding Conventions

- **Strict Layering:** `Router -> Service -> Repository -> Database`
  - **Routers (`app/routers/`):** HTTP parsing, response models, dependency injection only. Never place SQL queries or business logic in routers.
  - **Services (`app/services/`):** Business rules, domain validation, transaction coordination.
  - **Repositories (`app/repositories/`):** SQLAlchemy 2.x queries (`select(...)`, `Mapped[...]`) and persistence only.
  - **Models (`app/models/`):** Inherit from `Base`, `UUIDPrimaryKeyMixin`, and `TimestampMixin` (or `ImmutableAuditMixin` for ledgers).
- **Precision Rules:**
  - NEVER use `float` for monetary values, prices, margins, or produce weights/quantities. Always use `Decimal` in Python and `MONEY_NUMERIC` (`Numeric(14, 2)`) / `QUANTITY_NUMERIC` (`Numeric(12, 3)`) in SQLAlchemy.
  - Always store explicit `UnitOfMeasure` alongside quantities.
- **Timezones:** Store all timestamps in UTC (`DateTime(timezone=True)`). Convert to `Asia/Kolkata` only at the presentation layer.
- **Migrations:** Every schema change requires an Alembic migration in `backend/migrations/versions/`.

## 3. Frontend Coding Conventions

- **Framework:** Next.js App Router with TypeScript `strict: true`.
- **Design System:** Use semantic Tailwind tokens (`bg-background`, `text-foreground`, `bg-primary`, `text-muted-foreground`, etc.) defined in `src/app/globals.css`. Never hardcode hex colors in components.
- **Data Fetching:** Use `apiClient` (`src/services/api-client.ts`) and TanStack Query hooks (`src/hooks/`). Never show fake/mock metrics as real data.
- **Forms & Validation:** Use React Hook Form + Zod (`src/schemas/`).

## 4. Security Requirements

- Never commit `.env` files, API keys, passwords, or tokens.
- Never log sensitive fields (tokens, passwords, OTPs, bank accounts). The `redact_sensitive_processor` in `app/core/logging.py` must remain enabled.
- All operational endpoints must fail closed (use `require_authenticated_actor` / `require_roles` in Phase 02+). Never introduce mock authentication.
- External integrations (`app/integrations/`) must remain behind `BaseIntegrationClient.ensure_enabled()` and fail closed when disabled.

## 5. Testing & Quality Gates

Before marking any task complete, run and verify:
- Backend: `pytest`, `ruff check app tests`, `pip-audit -r requirements.txt`
- Frontend: `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build`
- Update `docs/IMPLEMENTATION_STATUS.md` whenever features are added or modified.
