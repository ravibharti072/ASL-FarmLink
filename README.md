# ASL FarmLink

**Connecting Farms. Empowering Businesses.**  
Developed by **Aerostate Lab**.

ASL FarmLink is a managed B2B agricultural supply chain management and automation platform. It connects farmers directly with commercial buyers (restaurants, hotels, cafés, caterers, street food vendors, vegetable/fruit sellers, and institutional buyers) through a centralized backend, unified database, web portals, and future WhatsApp/Voice/AI automation channels.

---

## Current Phase: Phase 01 — Project Foundation

Phase 01 establishes the modular monolith architecture, development environment, shared design system, database conventions, security baseline, and live frontend-to-backend health integration.

See [docs/IMPLEMENTATION_STATUS.md](docs/IMPLEMENTATION_STATUS.md) for a complete breakdown of completed vs. planned modules.

---

## Technology Stack

- **Frontend:** Next.js (App Router), TypeScript (strict), Tailwind CSS, Radix UI / shadcn-style primitives, Lucide Icons, TanStack Query, React Hook Form, Zod, Vitest
- **Backend:** Python FastAPI, SQLAlchemy 2.x, PostgreSQL, Alembic, Pydantic v2, Redis, Celery, structlog, Pytest, Ruff
- **Infrastructure:** Docker, Docker Compose, Environment-based configuration

---

## Quick Start (Docker Compose)

1. Copy environment configuration:
   ```bash
   cp .env.example .env
   ```
2. Start all services (PostgreSQL, Redis, FastAPI, Celery Worker, Next.js):
   ```bash
   docker compose up --build
   ```
3. Access services:
   - Frontend: http://localhost:3000
   - Backend API Docs (dev): http://localhost:8000/docs
   - Backend Health: http://localhost:8000/api/v1/health
   - Backend Readiness: http://localhost:8000/api/v1/ready

---

## Local Development (Without Docker)

### Backend
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements-dev.txt
uvicorn app.main:app --reload --port 8000
```

Run Celery worker (requires Redis):
```powershell
celery -A app.workers.celery_app:celery_app worker --loglevel=info
```

Run Alembic migrations:
```powershell
cd backend
alembic upgrade head
```

### Frontend
```powershell
cd frontend
npm install
npm run dev
```

---

## Quality & Testing Commands

### Backend
```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest
.\.venv\Scripts\python.exe -m ruff check app tests
.\.venv\Scripts\python.exe -m pip_audit -r requirements.txt
```

### Frontend
```powershell
cd frontend
npm run typecheck
npm run lint
npm run test
npm run build
```

---

## Database Reset (Destructive — Development Only)

> **WARNING:** Resetting the database destroys all local data. Never run against staging or production.

Using Docker Compose:
```bash
docker compose down -v
docker compose up -d postgres redis
```
Or run `./scripts/reset-db.ps1` (requires confirmation).

---

## Documentation Index

- [AGENTS.md](AGENTS.md) — Persistent instructions for coding agents
- [docs/PROJECT_OVERVIEW.md](docs/PROJECT_OVERVIEW.md)
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md)
- [docs/DATABASE_CONVENTIONS.md](docs/DATABASE_CONVENTIONS.md)
- [docs/API_CONVENTIONS.md](docs/API_CONVENTIONS.md)
- [docs/SECURITY_GUIDELINES.md](docs/SECURITY_GUIDELINES.md)
- [docs/DEVELOPMENT_ROADMAP.md](docs/DEVELOPMENT_ROADMAP.md)
- [docs/IMPLEMENTATION_STATUS.md](docs/IMPLEMENTATION_STATUS.md)
