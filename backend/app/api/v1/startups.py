from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user
from app.api.v1.startup_schemas import (
    StartupCreateRequest,
    StartupResponse,
    StartupUpdateRequest,
)
from app.db.models.conversation import Conversation
from app.db.models.document import Document
from app.db.models.financial_record import FinancialRecord
from app.db.models.startup import Startup
from app.db.models.user import User
from app.db.session import get_db

router = APIRouter(prefix="/startups", tags=["Startups"])

def get_owned_startup(
    startup_id: UUID,
    current_user: User,
    db: Session,
) -> Startup:
    """Return a startup only if it belongs to the authenticated user."""

    startup = (
        db.query(Startup)
        .filter(
            Startup.id == startup_id,
            Startup.owner_id == current_user.id,
        )
        .first()
    )

    if startup is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Startup not found.",
        )

    return startup

@router.post(
    "",
    response_model=StartupResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_startup(
    request: StartupCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    startup_data = request.model_dump()

    if startup_data["website"] is not None:
        startup_data["website"] = str(startup_data["website"])

    startup = Startup(
        **startup_data,
        owner_id=current_user.id,
    )

    db.add(startup)
    db.commit()
    db.refresh(startup)

    return startup

@router.get(
    "",
    response_model=list[StartupResponse],
    status_code=status.HTTP_200_OK,
)
def list_startups(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return (
        db.query(Startup)
        .filter(Startup.owner_id == current_user.id)
        .order_by(Startup.created_at.desc())
        .all()
    )

@router.get(
    "/{startup_id}",
    response_model=StartupResponse,
    status_code=status.HTTP_200_OK,
)
def get_startup(
    startup_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return get_owned_startup(startup_id, current_user, db)

@router.patch(
    "/{startup_id}",
    response_model=StartupResponse,
    status_code=status.HTTP_200_OK,
)
def update_startup(
    startup_id: UUID,
    request: StartupUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    startup = get_owned_startup(startup_id, current_user, db)

    update_data = request.model_dump(exclude_unset=True)

    if "website" in update_data and update_data["website"] is not None:
        update_data["website"] = str(update_data["website"])

    for field, value in update_data.items():
        setattr(startup, field, value)

    db.commit()
    db.refresh(startup)

    return startup

@router.delete(
    "/{startup_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_startup(
    startup_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    startup = get_owned_startup(startup_id, current_user, db)

    has_documents = (
        db.query(Document.id)
        .filter(Document.startup_id == startup.id)
        .first()
        is not None
    )

    has_financial_records = (
        db.query(FinancialRecord.id)
        .filter(FinancialRecord.startup_id == startup.id)
        .first()
        is not None
    )

    has_conversations = (
        db.query(Conversation.id)
        .filter(Conversation.startup_id == startup.id)
        .first()
        is not None
    )

    if has_documents or has_financial_records or has_conversations:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "Startup cannot be deleted while documents, "
                "financial records, or conversations are associated with it."
            ),
        )

    db.delete(startup)
    db.commit()

    return Response(status_code=status.HTTP_204_NO_CONTENT)