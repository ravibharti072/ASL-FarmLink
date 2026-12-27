"""PostgreSQL sequence helper with SQLite fallback for collision-free entity codes."""

from sqlalchemy import func, select, text
from sqlalchemy.orm import Session


def next_prefixed_code(
    db: Session,
    *,
    seq_name: str,
    prefix: str,
    model_cls: type,
    column_name: str,
    width: int = 5,
) -> str:
    """Generate next sequential prefixed code (e.g. INV-00001).

    Uses PostgreSQL native sequences in production (atomic across workers)
    and a count-plus-collision-check loop on SQLite for local tests.
    """
    bind = db.get_bind()
    if bind is not None and bind.dialect.name == "postgresql":
        next_val = int(db.execute(text(f"SELECT nextval('{seq_name}')")).scalar_one())  # noqa: S608
        return f"{prefix}-{next_val:0{width}d}"

    col = getattr(model_cls, column_name)
    count = int(db.scalar(select(func.count(model_cls.id))) or 0) + 1  # type: ignore[attr-defined]
    while True:
        candidate = f"{prefix}-{count:0{width}d}"
        exists = db.scalar(select(model_cls.id).where(col == candidate))  # type: ignore[attr-defined]
        if exists is None:
            return candidate
        count += 1
