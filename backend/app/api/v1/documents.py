
import logging
from datetime import timedelta
from uuid import UUID

from fastapi import (
    APIRouter,
    Depends,
    File,
    HTTPException,
    Response,
    UploadFile,
    status,
)
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user
from app.api.v1.document_schemas import DocumentResponse
from app.api.v1.startups import get_owned_startup
from app.core.config import settings
from app.db.models.document import Document
from app.db.models.document_chunk import DocumentChunk
from app.db.models.user import User
from app.db.session import get_db
from app.services.documents.storage import DocumentStorage
from app.services.documents.validation import DocumentValidationError
from app.tasks.document_tasks import process_document


logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/startups/{startup_id}/documents",
    tags=["Documents"],
)


def _is_active_lease(document: Document, database_now) -> bool:
    """Return True when the document holds an unexpired processing lease."""
    lease_expiry = database_now - timedelta(
        seconds=settings.document_processing_lease_seconds
    )
    return (
        document.processing_status == "processing"
        and document.processing_started_at is not None
        and document.processing_started_at > lease_expiry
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


@router.delete(
    "/{document_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_document(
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
        .with_for_update()
        .first()
    )

    if document is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document not found.",
        )

    if document.processing_status == "processing":
        database_now = db.query(func.now()).scalar()

        if _is_active_lease(document, database_now):
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    "Document is currently being processed and "
                    "cannot be deleted yet."
                ),
            )

    deleted_document_id = document.id
    storage_path = document.storage_path

    try:
        (
            db.query(DocumentChunk)
            .filter(DocumentChunk.document_id == deleted_document_id)
            .delete(synchronize_session=False)
        )
        db.delete(document)
        db.commit()

    except Exception as exc:
        db.rollback()
        logger.exception(
            "Unable to delete document record %s",
            deleted_document_id,
        )
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to delete the document record.",
        ) from exc

    try:
        DocumentStorage().delete_file(storage_path)
    except Exception:
        logger.exception(
            "Orphaned file cleanup failed after deleting document %s "
            "(storage_path=%s)",
            deleted_document_id,
            storage_path,
        )

    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/{document_id}/retry",
    response_model=DocumentResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
def retry_document(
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
        .with_for_update()
        .first()
    )

    if document is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document not found.",
        )

    if document.processing_status == "completed":
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Completed documents cannot be retried.",
        )

    if document.processing_status == "pending":
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Document is already queued for processing.",
        )

    if document.processing_status == "processing":
        database_now = db.query(func.now()).scalar()

        if _is_active_lease(document, database_now):
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Document is currently being processed.",
            )
    elif document.processing_status != "failed":
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Document is not eligible for retry.",
        )

    retry_document_id = document.id

    try:
        document.processing_status = "pending"
        document.processing_error = None
        document.processing_started_at = None
        document.processing_claim_token = None
        db.commit()
        db.refresh(document)

    except Exception as exc:
        db.rollback()
        logger.exception(
            "Unable to queue retry for document %s",
            retry_document_id,
        )
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to queue document retry.",
        ) from exc

    try:
        process_document.delay(str(retry_document_id))

    except Exception as exc:
        logger.exception(
            "Failed to enqueue retry for document %s",
            retry_document_id,
        )

        try:
            failed_doc = (
                db.query(Document)
                .filter(
                    Document.id == retry_document_id,
                    Document.startup_id == startup.id,
                )
                .with_for_update()
                .first()
            )

            if (
                failed_doc is not None
                and failed_doc.processing_status == "pending"
            ):
                failed_doc.processing_status = "failed"
                failed_doc.processing_error = (
                    "Unable to enqueue document processing task."
                )
                db.commit()
            else:
                db.rollback()

        except Exception:
            db.rollback()
            logger.exception(
                "Failed to revert document %s status after enqueue failure",
                retry_document_id,
            )

        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Document retry could not be queued. Please try again.",
        ) from exc

    return document
