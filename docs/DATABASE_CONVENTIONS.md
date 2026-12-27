# Database Conventions — ASL FarmLink

All database models live in `backend/app/models/` and inherit from `Base` (`backend/app/models/base.py`).

## Mandatory Conventions

1. **Primary Keys:** Use `UUIDPrimaryKeyMixin` (`UUID(as_uuid=True)` with `uuid.uuid4`).
2. **Timestamps:**
   - Store all timestamps in **UTC** using `DateTime(timezone=True)` via `TimestampMixin` (`created_at`, `updated_at`).
   - Convert to `Asia/Kolkata` only at the UI/reporting layer (`app/utils/datetime.py`).
3. **Numeric Precision (No Floats):**
   - Monetary values: `MONEY_NUMERIC` (`Numeric(14, 2)`) and Python `Decimal`.
   - Produce weights/quantities: `QUANTITY_NUMERIC` (`Numeric(12, 3)`) and Python `Decimal`.
   - Rates/margins: `RATE_NUMERIC` (`Numeric(10, 4)`).
4. **Units of Measurement:** Always pair quantity columns with an explicit `UnitOfMeasure` enum column (`kg`, `quintal`, `ton`, `piece`, `dozen`, `crate`, `bunch`, `bag`, `liter`).
5. **Soft Deletion:** Use `SoftDeleteMixin` (`deleted_at`) only on master entities (e.g., farmers, customers, products) where auditability is needed.
6. **Immutable Ledgers:** Financial transactions, payouts, and inventory ledger movements must use `ImmutableAuditMixin` (append-only, never updated or soft-deleted).
7. **Deterministic Naming:** `NAMING_CONVENTION` in `Base.metadata` ensures predictable constraint and index names across Alembic migrations.
8. **Migrations:** Every schema change must be captured via `alembic revision --autogenerate -m "..."` and reviewed before applying.
