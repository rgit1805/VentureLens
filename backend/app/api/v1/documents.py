
from uuid import UUID

from fastapi import (
    APIRouter,
    Depends,
    File,
    HTTPException,
    UploadFile,
    status,
)
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user
from app.api.v1.document_schemas import DocumentResponse
from app.api.v1.startups import get_owned_startup
from app.core.config import settings
from app.db.models.document import Document
from app.db.models.user import User
from app.db.session import get_db
from app.services.documents.storage import DocumentStorage
from app.services.documents.validation import DocumentValidationError
from app.tasks.document_tasks import process_document


router = APIRouter(
    prefix="/startups/{startup_id}/documents",
    tags=["Documents"],
)


@router.post(
    "",
    response_model=DocumentResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def upload_document(
    startup_id: UUID,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    startup = get_owned_startup(startup_id, current_user, db)

    try:
        content = await file.read(
            settings.max_upload_size_bytes + 1
        )

        storage = DocumentStorage()
        stored = storage.save_file(
            filename=file.filename or "",
            content=content,
        )

    except DocumentValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc

    finally:
        await file.close()

    document = Document(
        startup_id=startup.id,
        filename=file.filename or "",
        file_type=stored.file_type,
        storage_path=stored.storage_path,
        processing_status="pending",
    )

    try:
        db.add(document)
        db.commit()

    except Exception as exc:
        db.rollback()

        try:
            storage.delete_file(stored.storage_path)
        except OSError:
            pass

        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to save the document record.",
        ) from exc

    try:
        process_document.delay(str(document.id))

    except Exception as exc:
        db.rollback()

        document.processing_status = "failed"
        document.processing_error = (
            "Unable to enqueue document processing task."
        )

        try:
            db.commit()
        except Exception:
            db.rollback()

        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Document was saved but processing could not be queued. "
                f"Document ID: {document.id}"
            ),
        ) from exc

    return document


@router.get(
    "",
    response_model=list[DocumentResponse],
    status_code=status.HTTP_200_OK,
)
def list_documents(
    startup_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    startup = get_owned_startup(startup_id, current_user, db)

    return (
        db.query(Document)
        .filter(Document.startup_id == startup.id)
        .order_by(Document.created_at.desc())
        .all()
    )


@router.get(
    "/{document_id}",
    response_model=DocumentResponse,
    status_code=status.HTTP_200_OK,
)
def get_document(
    startup_id: UUID,
    document_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    startup = get_owned_startup(startup_id, current_user, db)

    document = (
        db.query(Document)
        .filter(
            Document.id == document_id,
            Document.startup_id == startup.id,
        )
        .first()
    )

    if document is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document not found.",
        )

    return document
