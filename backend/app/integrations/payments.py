"""Payment gateway and bank payout integration boundaries."""

from decimal import Decimal
from typing import Protocol

from app.integrations.base import BaseIntegrationClient


class PaymentGatewayProvider(Protocol):
    """Contract for customer payment collection."""

    async def create_payment_link(
        self, reference_id: str, amount_inr: Decimal
    ) -> dict[str, str]: ...


class BankPayoutProvider(Protocol):
    """Contract for farmer and vendor bank payouts."""

    async def initiate_payout(
        self, beneficiary_id: str, amount_inr: Decimal, idempotency_key: str
    ) -> dict[str, str]: ...


class PaymentGatewayClient(BaseIntegrationClient):
    """Boundary stub for payment gateway integration."""

    integration_name = "payment_gateway"

    async def create_payment_link(self, reference_id: str, amount_inr: Decimal) -> dict[str, str]:
        self.ensure_enabled()
        raise NotImplementedError(
            "Payment gateway integration will be implemented in a later phase."
        )


class BankPayoutClient(BaseIntegrationClient):
    """Boundary stub for bank payout integration."""

    integration_name = "bank_payout"

    async def initiate_payout(
        self, beneficiary_id: str, amount_inr: Decimal, idempotency_key: str
    ) -> dict[str, str]:
        self.ensure_enabled()
        raise NotImplementedError("Bank payout integration will be implemented in a later phase.")
