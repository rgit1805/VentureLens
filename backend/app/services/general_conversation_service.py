import logging
from collections.abc import Callable
from datetime import timedelta
from hashlib import sha256
from typing import Literal
from uuid import UUID, uuid4

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.ai.generation.general_gemini import GeneralGenerationResult
from app.ai.generation.general_prompts import (
    MAX_GENERAL_HISTORY_MESSAGES,
    MAX_GENERAL_HISTORY_TOTAL_CHARS,
    MAX_GENERAL_MESSAGE_CHARS,
    build_general_prompt,
    select_general_conversation_context,
)
from app.api.v1.general_conversation_schemas import (
    DEFAULT_GENERAL_CONVERSATION_TITLE,
    GeneralConversationDetailResponse,
    GeneralConversationListResponse,
    GeneralConversationResponse,
    GeneralConversationTurnResponse,
    GeneralMessageResponse,
)
from app.core.config import settings
from app.db.models.general_conversation import GeneralConversation
from app.db.models.general_message import GeneralMessage
from app.services.general_rate_limiter import (
    GeneralAssistantRateLimiter,
    RateLimitPermit,
)

logger = logging.getLogger(__name__)

_EXPIRED_TURN_ERROR_MESSAGE = "Response generation timed out. Please try again."
_FAILED_TURN_ERROR_MESSAGE = (
    "Assistant response is temporarily unavailable. Please try again."
)


class GeneralConversationNotFoundError(Exception):
    """Raised when a general conversation does not exist for the owner."""

    error_code = "conversation_not_found"


class GeneralActiveTurnError(Exception):
    """Raised when an active, unexpired turn lease blocks an operation."""

    error_code = "active_turn"


class GeneralIdempotencyConflictError(Exception):
    """Raised when a client_request_id is reused with different content."""

    error_code = "idempotency_conflict"


class GeneralDuplicatePendingRequestError(Exception):
    """Raised when the same client_request_id is currently being processed."""

    error_code = "pending_duplicate"


class GeneralFailedRequestReplayError(Exception):
    """Raised when replaying a client_request_id whose prior attempt failed."""

    error_code = "failed_replay"


class GeneralTurnExpiredError(Exception):
    """Raised when a conversation turn lease expired before completion."""

    error_code = "turn_expired"


class GeneralTurnGenerationFailedError(Exception):
    """Raised when AI generation fails during a general conversation turn."""

    error_code = "generation_failed"


class GeneralTurnFinalizationConflictError(Exception):
    """Raised when turn ownership was lost before finalization."""

    error_code = "turn_finalization_conflict"


def _is_active_turn_lease(
    conversation: GeneralConversation,
    database_clock,
) -> bool:
    if (
        conversation.active_turn_token is None
        or conversation.active_turn_started_at is None
    ):
        return False

    lease_expiry = database_clock - timedelta(
        seconds=settings.general_assistant_turn_lease_seconds
    )
    return conversation.active_turn_started_at > lease_expiry


def _get_turn_lease_flags(
    conversation: GeneralConversation,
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
    conversation: GeneralConversation,
    message_count: int,
    database_clock=None,
) -> GeneralConversationResponse:
    if database_clock is None:
        has_active_turn, has_expired_turn = False, False
    else:
        has_active_turn, has_expired_turn = _get_turn_lease_flags(
            conversation,
            database_clock,
        )

    return GeneralConversationResponse(
        id=conversation.id,
        title=conversation.title,
        created_at=conversation.created_at,
        updated_at=conversation.updated_at,
        message_count=message_count,
        has_active_turn=has_active_turn,
        has_expired_turn=has_expired_turn,
    )


def _to_message_response(message: GeneralMessage) -> GeneralMessageResponse:
    return GeneralMessageResponse(
        id=message.id,
        conversation_id=message.conversation_id,
        sequence_number=message.sequence_number,
        role=message.role,
        status=message.status,
        content=message.content,
        error_message=message.error_message,
        model_name=message.model_name,
        created_at=message.created_at,
    )


def _derive_conversation_title(content: str, max_length: int = 100) -> str:
    collapsed = " ".join(content.split())
    if not collapsed:
        return DEFAULT_GENERAL_CONVERSATION_TITLE
    if len(collapsed) <= max_length:
        return collapsed
    truncated = collapsed[:max_length].rsplit(" ", 1)[0].strip()
    return truncated or collapsed[:max_length]


class GeneralConversationService:
    """Manage owner-scoped General Assistant conversations and turn lifecycle."""

    def create_conversation(
        self,
        db: Session,
        owner_id: UUID,
        title: str | None = None,
    ) -> GeneralConversationResponse:
        conversation = GeneralConversation(
            owner_id=owner_id,
            title=title or DEFAULT_GENERAL_CONVERSATION_TITLE,
        )
        db.add(conversation)
        db.commit()
        db.refresh(conversation)
        return _to_conversation_response(conversation, message_count=0)

    def list_conversations(
        self,
        db: Session,
        owner_id: UUID,
        limit: int = 20,
        offset: int = 0,
    ) -> GeneralConversationListResponse:
        database_clock = db.query(func.clock_timestamp()).scalar()

        total = (
            db.query(func.count(GeneralConversation.id))
            .filter(GeneralConversation.owner_id == owner_id)
            .scalar()
        ) or 0

        counts_subquery = (
            db.query(
                GeneralMessage.conversation_id.label("conversation_id"),
                func.count(GeneralMessage.id).label("message_count"),
            )
            .group_by(GeneralMessage.conversation_id)
            .subquery()
        )

        rows = (
            db.query(
                GeneralConversation,
                func.coalesce(counts_subquery.c.message_count, 0),
            )
            .outerjoin(
                counts_subquery,
                counts_subquery.c.conversation_id == GeneralConversation.id,
            )
            .filter(GeneralConversation.owner_id == owner_id)
            .order_by(
                GeneralConversation.updated_at.desc(),
                GeneralConversation.id.desc(),
            )
            .offset(offset)
            .limit(limit)
            .all()
        )

        items = [
            _to_conversation_response(conv, int(msg_count), database_clock)
            for conv, msg_count in rows
        ]

        return GeneralConversationListResponse(
            items=items,
            total=int(total),
            limit=limit,
            offset=offset,
        )

    def get_conversation_detail(
        self,
        db: Session,
        owner_id: UUID,
        conversation_id: UUID,
        limit: int = 50,
        offset: int = 0,
        order: Literal["asc", "desc"] = "asc",
    ) -> GeneralConversationDetailResponse:
        conversation = (
            db.query(GeneralConversation)
            .filter(
                GeneralConversation.id == conversation_id,
                GeneralConversation.owner_id == owner_id,
            )
            .first()
        )
        if conversation is None:
            raise GeneralConversationNotFoundError("Conversation not found.")

        database_clock = db.query(func.clock_timestamp()).scalar()

        total_messages = (
            db.query(func.count(GeneralMessage.id))
            .filter(GeneralMessage.conversation_id == conversation.id)
            .scalar()
        ) or 0

        order_clause = (
            GeneralMessage.sequence_number.desc()
            if order == "desc"
            else GeneralMessage.sequence_number.asc()
        )

        messages = (
            db.query(GeneralMessage)
            .filter(GeneralMessage.conversation_id == conversation.id)
            .order_by(order_clause)
            .offset(offset)
            .limit(limit)
            .all()
        )

        return GeneralConversationDetailResponse(
            conversation=_to_conversation_response(
                conversation,
                message_count=int(total_messages),
                database_clock=database_clock,
            ),
            messages=[_to_message_response(msg) for msg in messages],
            total_messages=int(total_messages),
            limit=limit,
            offset=offset,
            order=order,
        )

    def rename_conversation(
        self,
        db: Session,
        owner_id: UUID,
        conversation_id: UUID,
        title: str,
    ) -> GeneralConversationResponse:
        conversation = (
            db.query(GeneralConversation)
            .filter(
                GeneralConversation.id == conversation_id,
                GeneralConversation.owner_id == owner_id,
            )
            .first()
        )
        if conversation is None:
            raise GeneralConversationNotFoundError("Conversation not found.")

        conversation.title = title
        db.commit()
        db.refresh(conversation)

        database_clock = db.query(func.clock_timestamp()).scalar()
        message_count = (
            db.query(func.count(GeneralMessage.id))
            .filter(GeneralMessage.conversation_id == conversation.id)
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
        owner_id: UUID,
        conversation_id: UUID,
    ) -> None:
        conversation = (
            db.query(GeneralConversation)
            .filter(
                GeneralConversation.id == conversation_id,
                GeneralConversation.owner_id == owner_id,
            )
            .with_for_update()
            .first()
        )
        if conversation is None:
            raise GeneralConversationNotFoundError("Conversation not found.")

        if (
            conversation.active_turn_token is not None
            or conversation.active_turn_started_at is not None
        ):
            database_clock = db.query(func.clock_timestamp()).scalar()
            if _is_active_turn_lease(conversation, database_clock):
                db.rollback()
                raise GeneralActiveTurnError(
                    "Conversation cannot be deleted while a response is "
                    "being generated."
                )

        (
            db.query(GeneralMessage)
            .filter(GeneralMessage.conversation_id == conversation.id)
            .delete(synchronize_session=False)
        )
        db.delete(conversation)
        db.commit()

    def _build_replay_response(
        self,
        db: Session,
        conversation: GeneralConversation,
        existing_user_msg: GeneralMessage,
    ) -> GeneralConversationTurnResponse:
        assistant_msg = (
            db.query(GeneralMessage)
            .filter(
                GeneralMessage.conversation_id == conversation.id,
                GeneralMessage.sequence_number
                == existing_user_msg.sequence_number + 1,
                GeneralMessage.role == "assistant",
            )
            .first()
        )
        total_messages = (
            db.query(func.count(GeneralMessage.id))
            .filter(GeneralMessage.conversation_id == conversation.id)
            .scalar()
        ) or 0
        database_clock = db.query(func.clock_timestamp()).scalar()

        return GeneralConversationTurnResponse(
            conversation=_to_conversation_response(
                conversation,
                int(total_messages),
                database_clock,
            ),
            user_message=_to_message_response(existing_user_msg),
            assistant_message=(
                _to_message_response(assistant_msg)
                if assistant_msg is not None
                else None
            ),
        )

    def _precheck_submission(
        self,
        db: Session,
        owner_id: UUID,
        conversation_id: UUID,
        request_hash: str,
        client_request_id: UUID,
    ) -> GeneralConversationTurnResponse | None:
        """Fast pre-check before consuming rate-limit quota or slots."""
        conversation = (
            db.query(GeneralConversation)
            .filter(
                GeneralConversation.id == conversation_id,
                GeneralConversation.owner_id == owner_id,
            )
            .first()
        )
        if conversation is None:
            raise GeneralConversationNotFoundError("Conversation not found.")

        existing = (
            db.query(GeneralMessage)
            .filter(
                GeneralMessage.conversation_id == conversation.id,
                GeneralMessage.client_request_id == client_request_id,
            )
            .first()
        )
        if existing is not None:
            if existing.request_hash != request_hash:
                db.rollback()
                raise GeneralIdempotencyConflictError(
                    "Idempotency key was already used with different content."
                )

            if existing.status == "completed":
                response = self._build_replay_response(
                    db, conversation, existing
                )
                db.rollback()
                return response

            if existing.status == "pending":
                database_clock = db.query(func.clock_timestamp()).scalar()
                if _is_active_turn_lease(conversation, database_clock):
                    db.rollback()
                    raise GeneralDuplicatePendingRequestError(
                        "This message is already being processed."
                    )
                # Expired pending turn will be recovered inside _claim_turn.
                db.rollback()
                return None

            db.rollback()
            raise GeneralFailedRequestReplayError(
                "This request previously failed. Submit a new request to retry."
            )

        if (
            conversation.active_turn_token is not None
            or conversation.active_turn_started_at is not None
        ):
            database_clock = db.query(func.clock_timestamp()).scalar()
            if _is_active_turn_lease(conversation, database_clock):
                db.rollback()
                raise GeneralActiveTurnError(
                    "A response is already being generated for this conversation."
                )

        db.rollback()
        return None

    def _claim_turn(
        self,
        db: Session,
        owner_id: UUID,
        conversation_id: UUID,
        content: str,
        request_hash: str,
        client_request_id: UUID,
    ) -> tuple[
        GeneralConversationTurnResponse | None,
        UUID | None,
        UUID | None,
        list[dict[str, str]],
    ]:
        conversation = (
            db.query(GeneralConversation)
            .filter(
                GeneralConversation.id == conversation_id,
                GeneralConversation.owner_id == owner_id,
            )
            .with_for_update()
            .first()
        )
        if conversation is None:
            raise GeneralConversationNotFoundError("Conversation not found.")

        existing = (
            db.query(GeneralMessage)
            .filter(
                GeneralMessage.conversation_id == conversation.id,
                GeneralMessage.client_request_id == client_request_id,
            )
            .first()
        )
        if existing is not None:
            if existing.request_hash != request_hash:
                db.rollback()
                raise GeneralIdempotencyConflictError(
                    "Idempotency key was already used with different content."
                )

            if existing.status == "completed":
                response = self._build_replay_response(
                    db, conversation, existing
                )
                db.rollback()
                return response, None, None, []

            if existing.status == "pending":
                database_clock = db.query(func.clock_timestamp()).scalar()
                if _is_active_turn_lease(conversation, database_clock):
                    db.rollback()
                    raise GeneralDuplicatePendingRequestError(
                        "This message is already being processed."
                    )

                existing.status = "failed"
                existing.error_message = _EXPIRED_TURN_ERROR_MESSAGE
                conversation.active_turn_token = None
                conversation.active_turn_started_at = None
                conversation.updated_at = database_clock
                db.commit()
                raise GeneralTurnExpiredError(_EXPIRED_TURN_ERROR_MESSAGE)

            db.rollback()
            raise GeneralFailedRequestReplayError(
                "This request previously failed. Submit a new request to retry."
            )

        if (
            conversation.active_turn_token is not None
            or conversation.active_turn_started_at is not None
        ):
            database_clock = db.query(func.clock_timestamp()).scalar()
            if _is_active_turn_lease(conversation, database_clock):
                db.rollback()
                raise GeneralActiveTurnError(
                    "A response is already being generated for this conversation."
                )

            (
                db.query(GeneralMessage)
                .filter(
                    GeneralMessage.conversation_id == conversation.id,
                    GeneralMessage.role == "user",
                    GeneralMessage.status == "pending",
                )
                .update(
                    {
                        GeneralMessage.status: "failed",
                        GeneralMessage.error_message: _EXPIRED_TURN_ERROR_MESSAGE,
                    },
                    synchronize_session=False,
                )
            )
            conversation.active_turn_token = None
            conversation.active_turn_started_at = None
            db.flush()

        max_seq = (
            db.query(func.coalesce(func.max(GeneralMessage.sequence_number), 0))
            .filter(GeneralMessage.conversation_id == conversation.id)
            .scalar()
        ) or 0
        next_seq = int(max_seq) + 1

        turn_token = uuid4()
        claim_clock = db.query(func.clock_timestamp()).scalar()

        user_message = GeneralMessage(
            conversation_id=conversation.id,
            sequence_number=next_seq,
            role="user",
            status="pending",
            content=content,
            client_request_id=client_request_id,
            request_hash=request_hash,
        )
        db.add(user_message)

        conversation.active_turn_token = turn_token
        conversation.active_turn_started_at = claim_clock
        conversation.updated_at = claim_clock
        if (
            conversation.title == DEFAULT_GENERAL_CONVERSATION_TITLE
            and next_seq == 1
        ):
            conversation.title = _derive_conversation_title(content)

        recent_completed = (
            db.query(GeneralMessage)
            .filter(
                GeneralMessage.conversation_id == conversation.id,
                GeneralMessage.status == "completed",
            )
            .order_by(GeneralMessage.sequence_number.desc())
            .limit(MAX_GENERAL_HISTORY_MESSAGES)
            .all()
        )
        history = select_general_conversation_context(
            list(reversed(recent_completed)),
            max_messages=MAX_GENERAL_HISTORY_MESSAGES,
            max_chars_per_message=MAX_GENERAL_MESSAGE_CHARS,
            max_total_chars=MAX_GENERAL_HISTORY_TOTAL_CHARS,
        )

        db.commit()
        return None, user_message.id, turn_token, history

    def _finalize_success(
        self,
        db: Session,
        owner_id: UUID,
        conversation_id: UUID,
        user_message_id: UUID,
        turn_token: UUID,
        generation_result: GeneralGenerationResult,
    ) -> GeneralConversationTurnResponse:
        conversation = (
            db.query(GeneralConversation)
            .filter(
                GeneralConversation.id == conversation_id,
                GeneralConversation.owner_id == owner_id,
            )
            .with_for_update()
            .first()
        )
        if conversation is None:
            db.rollback()
            raise GeneralConversationNotFoundError("Conversation not found.")

        final_clock = db.query(func.clock_timestamp()).scalar()

        if conversation.active_turn_token != turn_token:
            db.rollback()
            raise GeneralTurnFinalizationConflictError(
                "Conversation state changed while generating a response."
            )

        user_message = (
            db.query(GeneralMessage)
            .filter(
                GeneralMessage.id == user_message_id,
                GeneralMessage.conversation_id == conversation.id,
                GeneralMessage.role == "user",
                GeneralMessage.status == "pending",
            )
            .with_for_update()
            .first()
        )
        if user_message is None:
            db.rollback()
            raise GeneralTurnFinalizationConflictError(
                "Pending user message is no longer available for finalization."
            )

        if not _is_active_turn_lease(conversation, final_clock):
            user_message.status = "failed"
            user_message.error_message = _EXPIRED_TURN_ERROR_MESSAGE
            conversation.active_turn_token = None
            conversation.active_turn_started_at = None
            conversation.updated_at = final_clock
            db.commit()
            raise GeneralTurnExpiredError(_EXPIRED_TURN_ERROR_MESSAGE)

        user_message.status = "completed"
        assistant_message = GeneralMessage(
            conversation_id=conversation.id,
            sequence_number=user_message.sequence_number + 1,
            role="assistant",
            status="completed",
            content=generation_result.text,
            model_name=generation_result.model_name,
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
            db.query(func.count(GeneralMessage.id))
            .filter(GeneralMessage.conversation_id == conversation.id)
            .scalar()
        ) or 0

        return GeneralConversationTurnResponse(
            conversation=_to_conversation_response(
                conversation,
                int(total_messages),
                final_clock,
            ),
            user_message=_to_message_response(user_message),
            assistant_message=_to_message_response(assistant_message),
        )

    def _finalize_failure(
        self,
        db: Session,
        owner_id: UUID,
        conversation_id: UUID,
        user_message_id: UUID,
        turn_token: UUID,
    ) -> None:
        conversation = (
            db.query(GeneralConversation)
            .filter(
                GeneralConversation.id == conversation_id,
                GeneralConversation.owner_id == owner_id,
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
            db.query(GeneralMessage)
            .filter(
                GeneralMessage.id == user_message_id,
                GeneralMessage.conversation_id == conversation.id,
                GeneralMessage.role == "user",
                GeneralMessage.status == "pending",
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
        owner_id: UUID,
        conversation_id: UUID,
        content: str,
        client_request_id: UUID,
        provider_factory: Callable[[], object],
        rate_limiter: GeneralAssistantRateLimiter,
    ) -> tuple[GeneralConversationTurnResponse, bool]:
        normalized_content = content.strip()
        request_hash = sha256(normalized_content.encode("utf-8")).hexdigest()

        # Pre-check avoids consuming rate-limit quota on 404, 409, or replays.
        replay = self._precheck_submission(
            db=db,
            owner_id=owner_id,
            conversation_id=conversation_id,
            request_hash=request_hash,
            client_request_id=client_request_id,
        )
        if replay is not None:
            return replay, False

        permit: RateLimitPermit = rate_limiter.acquire(owner_id)
        slot_released = False

        try:
            try:
                (
                    claimed_replay,
                    user_message_id,
                    turn_token,
                    history,
                ) = self._claim_turn(
                    db=db,
                    owner_id=owner_id,
                    conversation_id=conversation_id,
                    content=normalized_content,
                    request_hash=request_hash,
                    client_request_id=client_request_id,
                )
            except Exception:
                # Refund quota & release slot if claim lost a race or failed.
                rate_limiter.refund(permit)
                slot_released = True
                raise

            if claimed_replay is not None:
                rate_limiter.refund(permit)
                slot_released = True
                return claimed_replay, False

            prompt = build_general_prompt(
                message=normalized_content,
                conversation_history=history,
            )

            try:
                provider = provider_factory()
                generation_result = provider.generate(prompt)
            except Exception as exc:
                logger.exception(
                    "General Assistant generation failed for conversation %s",
                    conversation_id,
                )
                db.rollback()
                try:
                    self._finalize_failure(
                        db=db,
                        owner_id=owner_id,
                        conversation_id=conversation_id,
                        user_message_id=user_message_id,
                        turn_token=turn_token,
                    )
                except Exception:
                    db.rollback()
                    logger.exception(
                        "Failed to record General Assistant turn failure for %s",
                        conversation_id,
                    )
                raise GeneralTurnGenerationFailedError(
                    _FAILED_TURN_ERROR_MESSAGE
                ) from exc

            db.rollback()
            response = self._finalize_success(
                db=db,
                owner_id=owner_id,
                conversation_id=conversation_id,
                user_message_id=user_message_id,
                turn_token=turn_token,
                generation_result=generation_result,
            )
            return response, True
        finally:
            if not slot_released:
                rate_limiter.release_slot(permit)
