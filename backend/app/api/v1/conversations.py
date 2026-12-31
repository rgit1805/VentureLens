from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user
from app.api.v1.conversation_schemas import (
    ConversationCreateRequest,
    ConversationDetailResponse,
    ConversationListResponse,
    ConversationResponse,
    ConversationTurnResponse,
    ConversationUpdateRequest,
    MessageCreateRequest,
)
from app.api.v1.questions import get_rag_answer_service
from app.api.v1.startups import get_owned_startup
from app.db.models.user import User
from app.db.session import get_db
from app.services.conversation_service import (
    ActiveConversationTurnError,
    ConversationNotFoundError,
    ConversationService,
    DuplicatePendingRequestError,
    FailedRequestReplayError,
    IdempotencyConflictError,
    TurnExpiredError,
    TurnFinalizationConflictError,
    TurnGenerationFailedError,
)

router = APIRouter(
    prefix="/startups/{startup_id}/conversations",
    tags=["Conversations"],
)

_conversation_service = ConversationService()


@router.post(
    "",
    response_model=ConversationResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_conversation(
    startup_id: UUID,
    request: ConversationCreateRequest | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    startup = get_owned_startup(startup_id, current_user, db)
    title = request.title if request is not None else None
    return _conversation_service.create_conversation(
        db=db,
        startup_id=startup.id,
        title=title,
    )


@router.get(
    "",
    response_model=ConversationListResponse,
    status_code=status.HTTP_200_OK,
)
def list_conversations(
    startup_id: UUID,
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    startup = get_owned_startup(startup_id, current_user, db)
    return _conversation_service.list_conversations(
        db=db,
        startup_id=startup.id,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/{conversation_id}",
    response_model=ConversationDetailResponse,
    status_code=status.HTTP_200_OK,
)
def get_conversation(
    startup_id: UUID,
    conversation_id: UUID,
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    order: Literal["asc", "desc"] = Query(default="asc"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    startup = get_owned_startup(startup_id, current_user, db)
    try:
        return _conversation_service.get_conversation_detail(
            db=db,
            startup_id=startup.id,
            conversation_id=conversation_id,
            limit=limit,
            offset=offset,
            order=order,
        )
    except ConversationNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc


@router.patch(
    "/{conversation_id}",
    response_model=ConversationResponse,
    status_code=status.HTTP_200_OK,
)
def rename_conversation(
    startup_id: UUID,
    conversation_id: UUID,
    request: ConversationUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    startup = get_owned_startup(startup_id, current_user, db)
    try:
        return _conversation_service.rename_conversation(
            db=db,
            startup_id=startup.id,
            conversation_id=conversation_id,
            title=request.title,
        )
    except ConversationNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc


@router.delete(
    "/{conversation_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_conversation(
    startup_id: UUID,
    conversation_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    startup = get_owned_startup(startup_id, current_user, db)
    try:
        _conversation_service.delete_conversation(
            db=db,
            startup_id=startup.id,
            conversation_id=conversation_id,
        )
    except ConversationNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc
    except ActiveConversationTurnError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc

    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/{conversation_id}/messages",
    response_model=ConversationTurnResponse,
    status_code=status.HTTP_201_CREATED,
)
def submit_conversation_message(
    startup_id: UUID,
    conversation_id: UUID,
    request: MessageCreateRequest,
    response: Response,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    startup = get_owned_startup(startup_id, current_user, db)

    try:
        turn_response, is_new_turn = _conversation_service.submit_message(
            db=db,
            startup_id=startup.id,
            conversation_id=conversation_id,
            question=request.question,
            client_request_id=request.client_request_id,
            answer_service_factory=get_rag_answer_service,
        )
    except ConversationNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc
    except (
        ActiveConversationTurnError,
        DuplicatePendingRequestError,
        FailedRequestReplayError,
        IdempotencyConflictError,
        TurnFinalizationConflictError,
    ) as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc
    except (TurnExpiredError, TurnGenerationFailedError) as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc

    if not is_new_turn:
        response.status_code = status.HTTP_200_OK

    return turn_response
