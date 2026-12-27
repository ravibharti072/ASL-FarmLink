"""Exact Decimal unit conversion utilities for agricultural produce."""

from decimal import ROUND_HALF_UP, Decimal

from fastapi import status

from app.core.exceptions import AppException

# Mass unit factors relative to 1 kg
MASS_FACTORS_TO_KG: dict[str, Decimal] = {
    "gram": Decimal("0.001"),
    "kg": Decimal("1"),
    "quintal": Decimal("100"),
}


def convert_quantity(
    *,
    quantity: Decimal,
    from_unit: str,
    to_unit: str,
    base_unit: str = "kg",
    crate_to_base_factor: Decimal | None = None,
    bunch_to_base_factor: Decimal | None = None,
) -> Decimal:
    """Convert a Decimal quantity between compatible units, rejecting incompatible conversions."""
    src = from_unit.strip().lower()
    dst = to_unit.strip().lower()
    base = base_unit.strip().lower()

    if src == dst:
        return quantity

    # Direct mass-to-mass conversion
    if src in MASS_FACTORS_TO_KG and dst in MASS_FACTORS_TO_KG:
        in_kg = quantity * MASS_FACTORS_TO_KG[src]
        return (in_kg / MASS_FACTORS_TO_KG[dst]).quantize(
            Decimal("0.001"), rounding=ROUND_HALF_UP
        )

    # Product-specific crate/bunch -> base_unit (and optionally mass)
    def _to_base(qty: Decimal, unit: str) -> Decimal | None:
        if unit == base:
            return qty
        if unit == "crate" and crate_to_base_factor is not None:
            return qty * crate_to_base_factor
        if unit == "bunch" and bunch_to_base_factor is not None:
            return qty * bunch_to_base_factor
        if unit in MASS_FACTORS_TO_KG and base in MASS_FACTORS_TO_KG:
            return (qty * MASS_FACTORS_TO_KG[unit]) / MASS_FACTORS_TO_KG[base]
        return None

    def _from_base(qty_in_base: Decimal, unit: str) -> Decimal | None:
        if unit == base:
            return qty_in_base
        if unit == "crate" and crate_to_base_factor is not None and crate_to_base_factor > 0:
            return qty_in_base / crate_to_base_factor
        if unit == "bunch" and bunch_to_base_factor is not None and bunch_to_base_factor > 0:
            return qty_in_base / bunch_to_base_factor
        if unit in MASS_FACTORS_TO_KG and base in MASS_FACTORS_TO_KG:
            return (qty_in_base * MASS_FACTORS_TO_KG[base]) / MASS_FACTORS_TO_KG[unit]
        return None

    in_base = _to_base(quantity, src)
    if in_base is not None:
        converted = _from_base(in_base, dst)
        if converted is not None:
            return converted.quantize(Decimal("0.001"), rounding=ROUND_HALF_UP)

    raise AppException(
        message=f"Incompatible unit conversion from '{from_unit}' to '{to_unit}'.",
        code="INCOMPATIBLE_UNIT_CONVERSION",
        status_code=status.HTTP_400_BAD_REQUEST,
    )
