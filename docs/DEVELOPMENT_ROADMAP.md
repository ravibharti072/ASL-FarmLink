# Development Roadmap — ASL FarmLink

1. **Phase 01 — Project Foundation (Current):** Repository structure, Docker Compose, FastAPI + SQLAlchemy 2.x + Alembic + Redis/Celery foundation, Next.js + Tailwind + Design System + App Shell, live health integration, and documentation.
2. **Phase 02 — Authentication & RBAC:** User accounts, JWT/session auth, `UserRole` enforcement (`super_admin`, `operations_staff`, `warehouse_staff`, `customer`, `farmer`, `driver`), and audit logging.
3. **Phase 03 — Master Data & Catalog:** Produce catalog, grades, units of measure, farmer onboarding, commercial customer onboarding, and mandi benchmark ingestion.
4. **Phase 04 — Demand, Procurement & Pricing:** Commercial order intake, daily demand aggregation, dynamic pricing/margin engine, and farmer procurement commitments.
5. **Phase 05 — Warehouse & Logistics:** Intake grading, crate inventory, route assignment, driver portal, and proof of delivery.
6. **Phase 06 — Billing, Payouts & Ledgers:** Immutable financial ledgers, customer invoicing, payment collection, and farmer bank payouts.
7. **Phase 07 — Omnichannel Automation:** Meta WhatsApp Cloud API, Voice/IVR ordering, and AI-assisted demand/ops automation.
