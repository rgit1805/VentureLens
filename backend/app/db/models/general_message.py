from datetime import datetime, timezone
from uuid import UUID, uuid4

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import UUID as PGUUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class GeneralMessage(Base):
    __tablename__ = "general_messages"

    __table_args__ = (
        CheckConstraint(
            "sequence_number >= 1",
            name="ck_general_messages_sequence_number_positive",
        ),
        CheckConstraint(
            "role IN ('user', 'assistant')",
            name="ck_general_messages_valid_role",
        ),
        CheckConstraint(
            "status IN ('pending', 'completed', 'failed')",
            name="ck_general_messages_valid_status",
        ),
        CheckConstraint(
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
        CheckConstraint(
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
        UniqueConstraint(
            "conversation_id",
            "sequence_number",
            name="uq_general_messages_conversation_sequence",
        ),
        Index(
            "uq_general_messages_conversation_client_request",
            "conversation_id",
            "client_request_id",
            unique=True,
            postgresql_where=text("client_request_id IS NOT NULL"),
        ),
        Index(
            "uq_general_messages_conversation_single_pending_user",
            "conversation_id",
            unique=True,
            postgresql_where=text("role = 'user' AND status = 'pending'"),
        ),
    )

    id: Mapped[UUID] = mapped_column(
        PGUUID(as_uuid=True),
        primary_key=True,
        default=uuid4,
    )

    conversation_id: Mapped[UUID] = mapped_column(
        PGUUID(as_uuid=True),
        ForeignKey("general_conversations.id"),
        nullable=False,
    )

    sequence_number: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
    )

    role: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
    )

    status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
    )

    content: Mapped[str] = mapped_column(
        Text,
        nullable=False,
    )

    error_message: Mapped[str | None] = mapped_column(
        Text,
        nullable=True,
    )

    client_request_id: Mapped[UUID | None] = mapped_column(
        PGUUID(as_uuid=True),
        nullable=True,
    )

    request_hash: Mapped[str | None] = mapped_column(
        String(64),
        nullable=True,
    )

    model_name: Mapped[str | None] = mapped_column(
        String(100),
        nullable=True,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
