"""create conversations and messages tables

Revision ID: 7b8c9d0e1f2a
Revises: 56979fc826af
Create Date: 2026-12-26 00:30:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = "7b8c9d0e1f2a"
down_revision: Union[str, Sequence[str], None] = "56979fc826af"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        "conversations",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("startup_id", postgresql.UUID(as_uuid=True), nullable=False),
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
            name="ck_conversations_active_turn_pair",
        ),
        sa.ForeignKeyConstraint(["startup_id"], ["startups.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_conversations_startup_updated_at",
        "conversations",
        ["startup_id", sa.text("updated_at DESC")],
        unique=False,
    )

    op.create_table(
        "messages",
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
        sa.Column(
            "answer_payload",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=True,
        ),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column(
            "client_request_id",
            postgresql.UUID(as_uuid=True),
            nullable=True,
        ),
        sa.Column("request_hash", sa.String(length=64), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "sequence_number >= 1",
            name="ck_messages_sequence_number_positive",
        ),
        sa.CheckConstraint(
            "role IN ('user', 'assistant')",
            name="ck_messages_valid_role",
        ),
        sa.CheckConstraint(
            "status IN ('pending', 'completed', 'failed')",
            name="ck_messages_valid_status",
        ),
        sa.CheckConstraint(
            "("
            "  role = 'user'"
            "  AND answer_payload IS NULL"
            "  AND client_request_id IS NOT NULL"
            "  AND request_hash IS NOT NULL"
            "  AND length(request_hash) = 64"
            ") OR ("
            "  role = 'assistant'"
            "  AND status = 'completed'"
            "  AND answer_payload IS NOT NULL"
            "  AND error_message IS NULL"
            "  AND client_request_id IS NULL"
            "  AND request_hash IS NULL"
            ")",
            name="ck_messages_role_payload_contract",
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
            name="ck_messages_failed_error_message",
        ),
        sa.ForeignKeyConstraint(["conversation_id"], ["conversations.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "conversation_id",
            "sequence_number",
            name="uq_messages_conversation_sequence",
        ),
    )
    op.create_index(
        "uq_messages_conversation_client_request",
        "messages",
        ["conversation_id", "client_request_id"],
        unique=True,
        postgresql_where=sa.text("client_request_id IS NOT NULL"),
    )
    op.create_index(
        "uq_messages_conversation_single_pending_user",
        "messages",
        ["conversation_id"],
        unique=True,
        postgresql_where=sa.text("role = 'user' AND status = 'pending'"),
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index(
        "uq_messages_conversation_single_pending_user",
        table_name="messages",
    )
    op.drop_index(
        "uq_messages_conversation_client_request",
        table_name="messages",
    )
    op.drop_table("messages")
    op.drop_index(
        "ix_conversations_startup_updated_at",
        table_name="conversations",
    )
    op.drop_table("conversations")
