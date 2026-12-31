import logging
from collections.abc import Callable
from datetime import timedelta
from hashlib import sha256
from typing import Literal
from uuid import UUID, uuid4

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.ai.generation.prompts import select_conversation_context
from app.ai.generation.schemas import RAGAnswer
from app.api.v1.conversation_schemas import (
    ConversationDetailResponse,
    ConversationListResponse,
    ConversationResponse,
    ConversationTurnResponse,
    DEFAULT_CONVERSATION_TITLE,
    MessageAnswerPayloadResponse,
    MessageCitationResponse,
    MessageResponse,
)
from app.core.config import settings
from app.db.models.conversation import Conversation
from app.db.models.document import Document
from app.db.models.message import Message

logger = logging.getLogger(__name__)

_EXPIRED_TURN_ERROR_MESSAGE = "Response generation timed out. Please try again."
_FAILED_TURN_ERROR_MESSAGE = (
    "Question answering is temporarily unavailable. Please try again."
)


class ConversationNotFoundError(Exception):
    """Raised when a conversation does not exist for the given startup."""


class ActiveConversationTurnError(Exception):
    """Raised when an active, unexpired turn lease blocks an operation."""


class IdempotencyConflictError(Exception):
    """Raised when a client_request_id is reused with a different question."""


class DuplicatePendingRequestError(Exception):
    """Raised when the same client_request_id is already being processed."""


class FailedRequestReplayError(Exception):
    """Raised when replaying a client_request_id whose prior attempt failed."""


class TurnExpiredError(Exception):
    """Raised when a conversation turn lease expired before completion."""


class TurnGenerationFailedError(Exception):
    """Raised when AI generation fails during a conversation turn."""


class TurnFinalizationConflictError(Exception):
    """Raised when turn ownership was lost before finalization."""


def _is_active_turn_lease(conversation: Conversation, database_clock) -> bool:
    if (
        conversation.active_turn_token is None
        or conversation.active_turn_started_at is None
    ):
        return False

    lease_expiry = database_clock - timedelta(
        seconds=settings.conversation_turn_lease_seconds
    )
    return conversation.active_turn_started_at > lease_expiry


def _get_turn_lease_flags(
    conversation: Conversation,
    database_clock,
) -> tuple[bool, bool]:
    if (
        conversation.active_turn_token is None
        or conversation.active_turn_started_at is None
    ):
        return False, False

    if _is_active_turn_lease(conversation, database_clock):
        return True, False

    return False, True


def _to_conversation_response(
    conversation: Conversation,
    message_count: int,
    database_clock=None,
) -> ConversationResponse:
    if database_clock is None:
        has_active_turn, has_expired_turn = False, False
    else:
        has_active_turn, has_expired_turn = _get_turn_lease_flags(
            conversation,
            database_clock,
        )

    return ConversationResponse(
        id=conversation.id,
        startup_id=conversation.startup_id,
        title=conversation.title,
        created_at=conversation.created_at,
        updated_at=conversation.updated_at,
        message_count=message_count,
        has_active_turn=has_active_turn,
        has_expired_turn=has_expired_turn,
    )


def _derive_conversation_title(question: str, max_length: int = 100) -> str:
    collapsed = " ".join(question.split())
    if not collapsed:
        return DEFAULT_CONVERSATION_TITLE
    if len(collapsed) <= max_length:
        return collapsed
    truncated = collapsed[:max_length].rsplit(" ", 1)[0].strip()
    return truncated or collapsed[:max_length]


def _summarize_rag_answer(answer: RAGAnswer) -> str:
    if answer.insufficient_evidence:
        return (
            answer.abstention_reason
            or "The available documents do not contain enough evidence to answer this question."
        )
    parts = [claim.text.strip() for claim in answer.claims if claim.text.strip()]
    return " ".join(parts) or "Answer generated from retrieved documents."


def _load_available_document_ids(
    db: Session,
    messages: list[Message],
) -> set[UUID]:
    document_ids: set[UUID] = set()
    for message in messages:
        if not message.answer_payload:
            continue
        for citation in message.answer_payload.get("citations", []):
            raw_doc_id = citation.get("document_id")
            if raw_doc_id is None:
                continue
            try:
                document_ids.add(UUID(str(raw_doc_id)))
            except (ValueError, TypeError):
                continue

    if not document_ids:
        return set()

    rows = (
        db.query(Document.id)
        .filter(Document.id.in_(document_ids))
        .all()
    )
    return {row[0] for row in rows}


def _to_message_response(
    message: Message,
    available_document_ids: set[UUID],
) -> MessageResponse:
    payload: MessageAnswerPayloadResponse | None = None
    if message.answer_payload is not None:
        raw_citations = message.answer_payload.get("citations", [])
        citations: list[MessageCitationResponse] = []
        for citation in raw_citations:
            raw_doc_id = citation.get("document_id")
            try:
                parsed_doc_id = UUID(str(raw_doc_id))
                is_available = parsed_doc_id in available_document_ids
            except (ValueError, TypeError):
                is_available = False

            citations.append(
                MessageCitationResponse(
                    citation_id=citation["citation_id"],
                    chunk_id=citation["chunk_id"],
                    document_id=citation["document_id"],
                    filename=citation["filename"],
                    page_number=citation.get("page_number"),
                    source_location=citation.get("source_location"),
                    source_available=is_available,
                )
            )

        payload = MessageAnswerPayloadResponse(
            insufficient_evidence=message.answer_payload["insufficient_evidence"],
            claims=message.answer_payload.get("claims", []),
            citations=citations,
            abstention_reason=message.answer_payload.get("abstention_reason"),
        )

    return MessageResponse(
        id=message.id,
        conversation_id=message.conversation_id,
        sequence_number=message.sequence_number,
        role=message.role,
        status=message.status,
        content=message.content,
        answer_payload=payload,
        error_message=message.error_message,
        created_at=message.created_at,
    )


class ConversationService:
    """Manage startup-scoped conversation CRUD, bounded history, and turns."""

    def create_conversation(
        self,
        db: Session,
        startup_id: UUID,
        title: str | None = None,
    ) -> ConversationResponse:
        conversation = Conversation(
            startup_id=startup_id,
            title=title or DEFAULT_CONVERSATION_TITLE,
        )
        db.add(conversation)
        db.commit()
        db.refresh(conversation)
        return _to_conversation_response(conversation, message_count=0)

    def list_conversations(
        self,
        db: Session,
        startup_id: UUID,
        limit: int = 20,
        offset: int = 0,
    ) -> ConversationListResponse:
        database_clock = db.query(func.clock_timestamp()).scalar()

        total = (
            db.query(func.count(Conversation.id))
            .filter(Conversation.startup_id == startup_id)
            .scalar()
        ) or 0

        counts_subquery = (
            db.query(
                Message.conversation_id.label("conversation_id"),
                func.count(Message.id).label("message_count"),
            )
            .group_by(Message.conversation_id)
            .subquery()
        )

        rows = (
            db.query(
                Conversation,
                func.coalesce(counts_subquery.c.message_count, 0),
            )
            .outerjoin(
                counts_subquery,
                counts_subquery.c.conversation_id == Conversation.id,
            )
            .filter(Conversation.startup_id == startup_id)
            .order_by(Conversation.updated_at.desc(), Conversation.id.desc())
            .offset(offset)
            .limit(limit)
            .all()
        )

        items = [
            _to_conversation_response(conv, int(msg_count), database_clock)
            for conv, msg_count in rows
        ]

        return ConversationListResponse(
            items=items,
            total=int(total),
            limit=limit,
            offset=offset,
        )

    def get_conversation_detail(
        self,
        db: Session,
        startup_id: UUID,
        conversation_id: UUID,
        limit: int = 50,
        offset: int = 0,
        order: Literal["asc", "desc"] = "asc",
    ) -> ConversationDetailResponse:
        conversation = (
            db.query(Conversation)
            .filter(
                Conversation.id == conversation_id,
                Conversation.startup_id == startup_id,
            )
            .first()
        )
        if conversation is None:
            raise ConversationNotFoundError("Conversation not found.")

        database_clock = db.query(func.clock_timestamp()).scalar()

        total_messages = (
            db.query(func.count(Message.id))
            .filter(Message.conversation_id == conversation.id)
            .scalar()
        ) or 0

        order_clause = (
            Message.sequence_number.desc()
            if order == "desc"
            else Message.sequence_number.asc()
        )

        messages = (
            db.query(Message)
            .filter(Message.conversation_id == conversation.id)
            .order_by(order_clause)
            .offset(offset)
            .limit(limit)
            .all()
        )

        available_doc_ids = _load_available_document_ids(db, messages)
        serialized_messages = [
            _to_message_response(msg, available_doc_ids)
            for msg in messages
        ]

        return ConversationDetailResponse(
            conversation=_to_conversation_response(
                conversation,
                message_count=int(total_messages),
                database_clock=database_clock,
            ),
            messages=serialized_messages,
            total_messages=int(total_messages),
            limit=limit,
            offset=offset,
            order=order,
        )

    def rename_conversation(
        self,
        db: Session,
        startup_id: UUID,
        conversation_id: UUID,
        title: str,
    ) -> ConversationResponse:
        conversation = (
            db.query(Conversation)
            .filter(
                Conversation.id == conversation_id,
                Conversation.startup_id == startup_id,
            )
            .first()
        )
        if conversation is None:
            raise ConversationNotFoundError("Conversation not found.")

        conversation.title = title
        db.commit()
        db.refresh(conversation)

        database_clock = db.query(func.clock_timestamp()).scalar()
        message_count = (
            db.query(func.count(Message.id))
            .filter(Message.conversation_id == conversation.id)
            .scalar()
        ) or 0

        return _to_conversation_response(
            conversation,
            int(message_count),
            database_clock,
        )

    def delete_conversation(
        self,
        db: Session,
        startup_id: UUID,
        conversation_id: UUID,
    ) -> None:
        conversation = (
            db.query(Conversation)
            .filter(
                Conversation.id == conversation_id,
                Conversation.startup_id == startup_id,
            )
            .with_for_update()
            .first()
        )
        if conversation is None:
            raise ConversationNotFoundError("Conversation not found.")

        if (
            conversation.active_turn_token is not None
            or conversation.active_turn_started_at is not None
        ):
            database_clock = db.query(func.clock_timestamp()).scalar()
            if _is_active_turn_lease(conversation, database_clock):
                db.rollback()
                raise ActiveConversationTurnError(
                    "Conversation cannot be deleted while a response is "
                    "being generated."
                )

        (
            db.query(Message)
            .filter(Message.conversation_id == conversation.id)
            .delete(synchronize_session=False)
        )
        db.delete(conversation)
        db.commit()

    def _claim_turn(
        self,
        db: Session,
        startup_id: UUID,
        conversation_id: UUID,
        question: str,
        client_request_id: UUID,
    ) -> tuple[
        ConversationTurnResponse | None,
        UUID | None,
        UUID | None,
        list[dict[str, str]],
    ]:
        normalized_question = question.strip()
        request_hash = sha256(normalized_question.encode("utf-8")).hexdigest()

        conversation = (
            db.query(Conversation)
            .filter(
                Conversation.id == conversation_id,
                Conversation.startup_id == startup_id,
            )
            .with_for_update()
            .first()
        )
        if conversation is None:
            raise ConversationNotFoundError("Conversation not found.")

        existing = (
            db.query(Message)
            .filter(
                Message.conversation_id == conversation.id,
                Message.client_request_id == client_request_id,
            )
            .first()
        )
        if existing is not None:
            if existing.request_hash != request_hash:
                db.rollback()
                raise IdempotencyConflictError(
                    "Idempotency key was already used with a different question."
                )

            if existing.status == "completed":
                assistant_msg = (
                    db.query(Message)
                    .filter(
                        Message.conversation_id == conversation.id,
                        Message.sequence_number == existing.sequence_number + 1,
                        Message.role == "assistant",
                    )
                    .first()
                )
                total_messages = (
                    db.query(func.count(Message.id))
                    .filter(Message.conversation_id == conversation.id)
                    .scalar()
                ) or 0
                database_clock = db.query(func.clock_timestamp()).scalar()
                msgs = [existing] + ([assistant_msg] if assistant_msg else [])
                available_docs = _load_available_document_ids(db, msgs)
                response = ConversationTurnResponse(
                    conversation=_to_conversation_response(
                        conversation,
                        int(total_messages),
                        database_clock,
                    ),
                    user_message=_to_message_response(existing, available_docs),
                    assistant_message=(
                        _to_message_response(assistant_msg, available_docs)
                        if assistant_msg is not None
                        else None
                    ),
                )
                db.rollback()
                return response, None, None, []

            if existing.status == "pending":
                database_clock = db.query(func.clock_timestamp()).scalar()
                if _is_active_turn_lease(conversation, database_clock):
                    db.rollback()
                    raise DuplicatePendingRequestError(
                        "This question is already being processed."
                    )

                existing.status = "failed"
                existing.error_message = _EXPIRED_TURN_ERROR_MESSAGE
                conversation.active_turn_token = None
                conversation.active_turn_started_at = None
                conversation.updated_at = database_clock
                db.commit()
                raise TurnExpiredError(_EXPIRED_TURN_ERROR_MESSAGE)

            db.rollback()
            raise FailedRequestReplayError(
                "This request previously failed. Submit a new request to retry."
            )

        if (
            conversation.active_turn_token is not None
            or conversation.active_turn_started_at is not None
        ):
            database_clock = db.query(func.clock_timestamp()).scalar()
            if _is_active_turn_lease(conversation, database_clock):
                db.rollback()
                raise ActiveConversationTurnError(
                    "A response is already being generated for this conversation."
                )

            (
                db.query(Message)
                .filter(
                    Message.conversation_id == conversation.id,
                    Message.role == "user",
                    Message.status == "pending",
                )
                .update(
                    {
                        Message.status: "failed",
                        Message.error_message: _EXPIRED_TURN_ERROR_MESSAGE,
                    },
                    synchronize_session=False,
                )
            )
            conversation.active_turn_token = None
            conversation.active_turn_started_at = None
            db.flush()

        max_seq = (
            db.query(func.coalesce(func.max(Message.sequence_number), 0))
            .filter(Message.conversation_id == conversation.id)
            .scalar()
        ) or 0
        next_seq = int(max_seq) + 1

        turn_token = uuid4()
        claim_clock = db.query(func.clock_timestamp()).scalar()

        user_message = Message(
            conversation_id=conversation.id,
            sequence_number=next_seq,
            role="user",
            status="pending",
            content=normalized_question,
            client_request_id=client_request_id,
            request_hash=request_hash,
        )
        db.add(user_message)

        conversation.active_turn_token = turn_token
        conversation.active_turn_started_at = claim_clock
        conversation.updated_at = claim_clock
        if (
            conversation.title == DEFAULT_CONVERSATION_TITLE
            and next_seq == 1
        ):
            conversation.title = _derive_conversation_title(
                normalized_question
            )

        recent_completed = (
            db.query(Message)
            .filter(
                Message.conversation_id == conversation.id,
                Message.status == "completed",
            )
            .order_by(Message.sequence_number.desc())
            .limit(6)
            .all()
        )
        history = select_conversation_context(list(reversed(recent_completed)))

        db.commit()
        return None, user_message.id, turn_token, history

    def _finalize_success(
        self,
        db: Session,
        startup_id: UUID,
        conversation_id: UUID,
        user_message_id: UUID,
        turn_token: UUID,
        rag_answer: RAGAnswer,
    ) -> ConversationTurnResponse:
        conversation = (
            db.query(Conversation)
            .filter(
                Conversation.id == conversation_id,
                Conversation.startup_id == startup_id,
            )
            .with_for_update()
            .first()
        )
        if conversation is None:
            db.rollback()
            raise ConversationNotFoundError("Conversation not found.")

        final_clock = db.query(func.clock_timestamp()).scalar()

        if conversation.active_turn_token != turn_token:
            db.rollback()
            raise TurnFinalizationConflictError(
                "Conversation state changed while generating a response."
            )

        user_message = (
            db.query(Message)
            .filter(
                Message.id == user_message_id,
                Message.conversation_id == conversation.id,
                Message.role == "user",
                Message.status == "pending",
            )
            .with_for_update()
            .first()
        )
        if user_message is None:
            db.rollback()
            raise TurnFinalizationConflictError(
                "Pending user message is no longer available for finalization."
            )

        if not _is_active_turn_lease(conversation, final_clock):
            user_message.status = "failed"
            user_message.error_message = _EXPIRED_TURN_ERROR_MESSAGE
            conversation.active_turn_token = None
            conversation.active_turn_started_at = None
            conversation.updated_at = final_clock
            db.commit()
            raise TurnExpiredError(_EXPIRED_TURN_ERROR_MESSAGE)

        user_message.status = "completed"
        assistant_message = Message(
            conversation_id=conversation.id,
            sequence_number=user_message.sequence_number + 1,
            role="assistant",
            status="completed",
            content=_summarize_rag_answer(rag_answer),
            answer_payload=rag_answer.model_dump(mode="json"),
        )
        db.add(assistant_message)

        conversation.active_turn_token = None
        conversation.active_turn_started_at = None
        conversation.updated_at = final_clock
        db.commit()

        db.refresh(conversation)
        db.refresh(user_message)
        db.refresh(assistant_message)

        total_messages = (
            db.query(func.count(Message.id))
            .filter(Message.conversation_id == conversation.id)
            .scalar()
        ) or 0
        available_docs = _load_available_document_ids(db, [assistant_message])

        return ConversationTurnResponse(
            conversation=_to_conversation_response(
                conversation,
                int(total_messages),
                final_clock,
            ),
            user_message=_to_message_response(user_message, available_docs),
            assistant_message=_to_message_response(
                assistant_message,
                available_docs,
            ),
        )

    def _finalize_failure(
        self,
        db: Session,
        startup_id: UUID,
        conversation_id: UUID,
        user_message_id: UUID,
        turn_token: UUID,
    ) -> None:
        conversation = (
            db.query(Conversation)
            .filter(
                Conversation.id == conversation_id,
                Conversation.startup_id == startup_id,
            )
            .with_for_update()
            .first()
        )
        if conversation is None:
            db.rollback()
            return

        if conversation.active_turn_token != turn_token:
            db.rollback()
            return

        user_message = (
            db.query(Message)
            .filter(
                Message.id == user_message_id,
                Message.conversation_id == conversation.id,
                Message.role == "user",
                Message.status == "pending",
            )
            .with_for_update()
            .first()
        )
        if user_message is None:
            db.rollback()
            return

        final_clock = db.query(func.clock_timestamp()).scalar()
        user_message.status = "failed"
        user_message.error_message = _FAILED_TURN_ERROR_MESSAGE
        conversation.active_turn_token = None
        conversation.active_turn_started_at = None
        conversation.updated_at = final_clock
        db.commit()

    def submit_message(
        self,
        db: Session,
        startup_id: UUID,
        conversation_id: UUID,
        question: str,
        client_request_id: UUID,
        answer_service_factory: Callable[[], object],
    ) -> tuple[ConversationTurnResponse, bool]:
        (
            replayed_response,
            user_message_id,
            turn_token,
            history,
        ) = self._claim_turn(
            db=db,
            startup_id=startup_id,
            conversation_id=conversation_id,
            question=question,
            client_request_id=client_request_id,
        )

        if replayed_response is not None:
            return replayed_response, False

        try:
            answer_service = answer_service_factory()
            rag_answer = answer_service.answer_question(
                db=db,
                startup_id=startup_id,
                question=question.strip(),
                top_k=5,
                conversation_history=history,
            )
        except Exception as exc:
            logger.exception(
                "Conversation turn generation failed for conversation %s",
                conversation_id,
            )
            db.rollback()
            try:
                self._finalize_failure(
                    db=db,
                    startup_id=startup_id,
                    conversation_id=conversation_id,
                    user_message_id=user_message_id,
                    turn_token=turn_token,
                )
            except Exception:
                db.rollback()
                logger.exception(
                    "Failed to record turn failure for conversation %s",
                    conversation_id,
                )
            raise TurnGenerationFailedError(
                "Question answering is temporarily unavailable."
            ) from exc

        # Ensure any read transaction from retrieval is closed before finalization.
        db.rollback()
        response = self._finalize_success(
            db=db,
            startup_id=startup_id,
            conversation_id=conversation_id,
            user_message_id=user_message_id,
            turn_token=turn_token,
            rag_answer=rag_answer,
        )
        return response, True
