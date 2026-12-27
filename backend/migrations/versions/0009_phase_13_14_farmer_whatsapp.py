"""Phase 13 & 14 Farmer Portal and WhatsApp Integration (MVP).

Revision ID: 0009_phase_13_14_farmer_whatsapp
Revises: 0008_phase_11_12_procurement_mvp
Create Date: 2026-12-07 13:30:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0009_phase_13_14_farmer_whatsapp"
down_revision: str | None = "0008_phase_11_12_procurement_mvp"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "whatsapp_conversations",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("phone_number", sa.String(length=24), nullable=False),
        sa.Column(
            "contact_type",
            sa.String(length=24),
            nullable=False,
            server_default=sa.text("'unknown'"),
        ),
        sa.Column("farmer_id", sa.Uuid(), nullable=True),
        sa.Column("customer_id", sa.Uuid(), nullable=True),
        sa.Column("display_name", sa.String(length=150), nullable=True),
        sa.Column("opted_in", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("consent_updated_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_inbound_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_message_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("unread_count", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["customer_id"], ["customers.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["farmer_id"], ["farmers.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("phone_number"),
    )
    op.create_index(
        "ix_whatsapp_conversations_phone_number", "whatsapp_conversations", ["phone_number"]
    )
    op.create_index(
        "ix_whatsapp_conversations_contact_type", "whatsapp_conversations", ["contact_type"]
    )
    op.create_index(
        "ix_whatsapp_conversations_farmer_id", "whatsapp_conversations", ["farmer_id"]
    )
    op.create_index(
        "ix_whatsapp_conversations_customer_id", "whatsapp_conversations", ["customer_id"]
    )
    op.create_index(
        "ix_whatsapp_conversations_last_message_at",
        "whatsapp_conversations",
        ["last_message_at"],
    )

    op.create_table(
        "whatsapp_messages",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("conversation_id", sa.Uuid(), nullable=False),
        sa.Column("direction", sa.String(length=16), nullable=False),
        sa.Column(
            "message_type",
            sa.String(length=24),
            nullable=False,
            server_default=sa.text("'text'"),
        ),
        sa.Column("template_name", sa.String(length=100), nullable=True),
        sa.Column("language_code", sa.String(length=16), nullable=True),
        sa.Column("body", sa.String(length=2000), nullable=False),
        sa.Column("meta_message_id", sa.String(length=128), nullable=True),
        sa.Column(
            "status", sa.String(length=24), nullable=False, server_default=sa.text("'queued'")
        ),
        sa.Column("error_message", sa.String(length=500), nullable=True),
        sa.Column("retry_count", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column("related_po_id", sa.Uuid(), nullable=True),
        sa.Column("related_order_id", sa.Uuid(), nullable=True),
        sa.Column("sent_by", sa.Uuid(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["conversation_id"], ["whatsapp_conversations.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(["related_order_id"], ["orders.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["related_po_id"], ["purchase_orders.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("meta_message_id"),
    )
    op.create_index(
        "ix_whatsapp_messages_conversation_id", "whatsapp_messages", ["conversation_id"]
    )
    op.create_index("ix_whatsapp_messages_direction", "whatsapp_messages", ["direction"])
    op.create_index(
        "ix_whatsapp_messages_meta_message_id", "whatsapp_messages", ["meta_message_id"]
    )
    op.create_index("ix_whatsapp_messages_status", "whatsapp_messages", ["status"])

    op.create_table(
        "whatsapp_webhook_events",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("event_key", sa.String(length=128), nullable=False),
        sa.Column("event_type", sa.String(length=40), nullable=False),
        sa.Column("payload", sa.JSON(), nullable=False),
        sa.Column("processed", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("event_key"),
    )
    op.create_index(
        "ix_whatsapp_webhook_events_event_key", "whatsapp_webhook_events", ["event_key"]
    )

    op.create_table(
        "automation_trigger_settings",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("trigger_key", sa.String(length=64), nullable=False),
        sa.Column("name", sa.String(length=150), nullable=False),
        sa.Column("description", sa.String(length=500), nullable=False),
        sa.Column("is_enabled", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("template_name", sa.String(length=100), nullable=False),
        sa.Column("updated_by", sa.Uuid(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("trigger_key"),
    )
    op.create_index(
        "ix_automation_trigger_settings_trigger_key",
        "automation_trigger_settings",
        ["trigger_key"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_automation_trigger_settings_trigger_key", table_name="automation_trigger_settings"
    )
    op.drop_table("automation_trigger_settings")
    op.drop_index("ix_whatsapp_webhook_events_event_key", table_name="whatsapp_webhook_events")
    op.drop_table("whatsapp_webhook_events")
    op.drop_index("ix_whatsapp_messages_status", table_name="whatsapp_messages")
    op.drop_index("ix_whatsapp_messages_meta_message_id", table_name="whatsapp_messages")
    op.drop_index("ix_whatsapp_messages_direction", table_name="whatsapp_messages")
    op.drop_index("ix_whatsapp_messages_conversation_id", table_name="whatsapp_messages")
    op.drop_table("whatsapp_messages")
    op.drop_index(
        "ix_whatsapp_conversations_last_message_at", table_name="whatsapp_conversations"
    )
    op.drop_index("ix_whatsapp_conversations_customer_id", table_name="whatsapp_conversations")
    op.drop_index("ix_whatsapp_conversations_farmer_id", table_name="whatsapp_conversations")
    op.drop_index("ix_whatsapp_conversations_contact_type", table_name="whatsapp_conversations")
    op.drop_index("ix_whatsapp_conversations_phone_number", table_name="whatsapp_conversations")
    op.drop_table("whatsapp_conversations")
