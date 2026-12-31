from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.ai.generation.general_gemini import GeneralGeminiGenerationProvider
from app.api.dependencies import get_current_user
from app.api.v1.general_conversation_schemas import (
    GeneralConversationCreateRequest,
    GeneralConversationDetailResponse,
    GeneralConversationListResponse,
    GeneralConversationResponse,
    GeneralConversationTurnResponse,
    GeneralConversationUpdateRequest,
    GeneralMessageCreateRequest,
)
from app.db.models.user import User
from app.db.session import get_db
from app.services.general_conversation_service import (
    GeneralActiveTurnError,
    GeneralConversationNotFoundError,
    GeneralConversationService,
    GeneralDuplicatePendingRequestError,
    GeneralFailedRequestReplayError,
    GeneralIdempotencyConflictError,
    GeneralTurnExpiredError,
    GeneralTurnFinalizationConflictError,
    GeneralTurnGenerationFailedError,
)
from app.services.general_rate_limiter import (
    GeneralAssistantRateLimiter,
    RateLimitBackendUnavailableError,
    RateLimitExceededError,
)

router = APIRouter(
    prefix="/assistant/conversations",
    tags=["General Assistant"],
)

_service = GeneralConversationService()
_rate_limiter = GeneralAssistantRateLimiter()


def _error_headers(exc: Exception) -> dict[str, str]:
    """Expose a stable machine-readable code beside the human-readable detail.

    The discriminator is derived from the exception type, never from the
    message text, so control flow in clients stays independent of prose.
    """
    code = getattr(exc, "error_code", None)
    return {"X-Error-Code": code} if isinstance(code, str) else {}


def get_general_generation_provider() -> GeneralGeminiGenerationProvider:
    """Lazy factory so auth/404/409/429 paths never construct a Gemini client."""
    return GeneralGeminiGenerationProvider()


def get_general_rate_limiter() -> GeneralAssistantRateLimiter:
    """Dependency hook allowing isolated Redis clients in tests."""
    return _rate_limiter


@router.post(
    "",
    response_model=GeneralConversationResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_general_conversation(
    request: GeneralConversationCreateRequest | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    title = request.title if request is not None else None
    return _service.create_conversation(
        db=db,
        owner_id=current_user.id,
        title=title,
    )


@router.get(
    "",
    response_model=GeneralConversationListResponse,
    status_code=status.HTTP_200_OK,
)
def list_general_conversations(
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return _service.list_conversations(
        db=db,
        owner_id=current_user.id,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/{conversation_id}",
    response_model=GeneralConversationDetailResponse,
    status_code=status.HTTP_200_OK,
)
def get_general_conversation(
    conversation_id: UUID,
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    order: Literal["asc", "desc"] = Query(default="asc"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        return _service.get_conversation_detail(
            db=db,
            owner_id=current_user.id,
            conversation_id=conversation_id,
            limit=limit,
            offset=offset,
            order=order,
        )
    except GeneralConversationNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
            headers=_error_headers(exc),
        ) from exc


@router.patch(
    "/{conversation_id}",
    response_model=GeneralConversationResponse,
    status_code=status.HTTP_200_OK,
)
def rename_general_conversation(
    conversation_id: UUID,
    request: GeneralConversationUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        return _service.rename_conversation(
            db=db,
            owner_id=current_user.id,
            conversation_id=conversation_id,
            title=request.title,
        )
    except GeneralConversationNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
            headers=_error_headers(exc),
        ) from exc


@router.delete(
    "/{conversation_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_general_conversation(
    conversation_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        _service.delete_conversation(
            db=db,
            owner_id=current_user.id,
            conversation_id=conversation_id,
        )
    except GeneralConversationNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
            headers=_error_headers(exc),
        ) from exc
    except GeneralActiveTurnError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
            headers=_error_headers(exc),
        ) from exc

    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/{conversation_id}/messages",
    response_model=GeneralConversationTurnResponse,
    status_code=status.HTTP_201_CREATED,
)
def submit_general_conversation_message(
    conversation_id: UUID,
    request: GeneralMessageCreateRequest,
    response: Response,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    rate_limiter: GeneralAssistantRateLimiter = Depends(
        get_general_rate_limiter
    ),
):
    try:
        turn_response, is_new_turn = _service.submit_message(
            db=db,
            owner_id=current_user.id,
            conversation_id=conversation_id,
            content=request.content,
            client_request_id=request.client_request_id,
            provider_factory=get_general_generation_provider,
            rate_limiter=rate_limiter,
        )
    except GeneralConversationNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
            headers=_error_headers(exc),
        ) from exc
    except (
        GeneralActiveTurnError,
        GeneralDuplicatePendingRequestError,
        GeneralFailedRequestReplayError,
        GeneralIdempotencyConflictError,
        GeneralTurnFinalizationConflictError,
    ) as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
            headers=_error_headers(exc),
        ) from exc
    except RateLimitExceededError as exc:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=str(exc),
            headers={
                "Retry-After": str(exc.retry_after_seconds),
                **_error_headers(exc),
            },
        ) from exc
    except (
        RateLimitBackendUnavailableError,
        GeneralTurnExpiredError,
        GeneralTurnGenerationFailedError,
    ) as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
            headers=_error_headers(exc),
        ) from exc

    if not is_new_turn:
        response.status_code = status.HTTP_200_OK

    return turn_response
