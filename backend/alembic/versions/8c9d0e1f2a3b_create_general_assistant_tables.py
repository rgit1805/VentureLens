"""create general assistant tables

Revision ID: 8c9d0e1f2a3b
Revises: 7b8c9d0e1f2a
Create Date: 2026-12-27 17:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = "8c9d0e1f2a3b"
down_revision: Union[str, Sequence[str], None] = "7b8c9d0e1f2a"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        "general_conversations",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("owner_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column(
            "active_turn_started_at",
            sa.DateTime(timezone=True),
            nullable=True,
        ),
        sa.Column(
            "active_turn_token",
            postgresql.UUID(as_uuid=True),
            nullable=True,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "(active_turn_token IS NULL) = (active_turn_started_at IS NULL)",
            name="ck_general_conversations_active_turn_pair",
        ),
        sa.ForeignKeyConstraint(["owner_id"], ["users.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_general_conversations_owner_updated_at_id",
        "general_conversations",
        ["owner_id", sa.text("updated_at DESC"), sa.text("id DESC")],
        unique=False,
    )

    op.create_table(
        "general_messages",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column(
            "conversation_id",
            postgresql.UUID(as_uuid=True),
            nullable=False,
        ),
        sa.Column("sequence_number", sa.Integer(), nullable=False),
        sa.Column("role", sa.String(length=20), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column(
            "client_request_id",
            postgresql.UUID(as_uuid=True),
            nullable=True,
        ),
        sa.Column("request_hash", sa.String(length=64), nullable=True),
        sa.Column("model_name", sa.String(length=100), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "sequence_number >= 1",
            name="ck_general_messages_sequence_number_positive",
        ),
        sa.CheckConstraint(
            "role IN ('user', 'assistant')",
            name="ck_general_messages_valid_role",
        ),
        sa.CheckConstraint(
            "status IN ('pending', 'completed', 'failed')",
            name="ck_general_messages_valid_status",
        ),
        sa.CheckConstraint(
            "("
            "  role = 'user'"
            "  AND client_request_id IS NOT NULL"
            "  AND request_hash IS NOT NULL"
            "  AND length(request_hash) = 64"
            "  AND model_name IS NULL"
            ") OR ("
            "  role = 'assistant'"
            "  AND status = 'completed'"
            "  AND error_message IS NULL"
            "  AND client_request_id IS NULL"
            "  AND request_hash IS NULL"
            "  AND (model_name IS NULL OR length(btrim(model_name)) > 0)"
            ")",
            name="ck_general_messages_role_contract",
        ),
        sa.CheckConstraint(
            "("
            "  status = 'failed'"
            "  AND error_message IS NOT NULL"
            "  AND length(btrim(error_message)) > 0"
            ") OR ("
            "  status <> 'failed'"
            "  AND error_message IS NULL"
            ")",
            name="ck_general_messages_failed_error_message",
        ),
        sa.ForeignKeyConstraint(
            ["conversation_id"],
            ["general_conversations.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "conversation_id",
            "sequence_number",
            name="uq_general_messages_conversation_sequence",
        ),
    )
    op.create_index(
        "uq_general_messages_conversation_client_request",
        "general_messages",
        ["conversation_id", "client_request_id"],
        unique=True,
        postgresql_where=sa.text("client_request_id IS NOT NULL"),
    )
    op.create_index(
        "uq_general_messages_conversation_single_pending_user",
        "general_messages",
        ["conversation_id"],
        unique=True,
        postgresql_where=sa.text("role = 'user' AND status = 'pending'"),
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index(
        "uq_general_messages_conversation_single_pending_user",
        table_name="general_messages",
    )
    op.drop_index(
        "uq_general_messages_conversation_client_request",
        table_name="general_messages",
    )
    op.drop_table("general_messages")
    op.drop_index(
        "ix_general_conversations_owner_updated_at_id",
        table_name="general_conversations",
    )
    op.drop_table("general_conversations")
