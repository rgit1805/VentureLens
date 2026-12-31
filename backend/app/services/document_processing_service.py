
import logging
from dataclasses import dataclass
from datetime import timedelta
from uuid import UUID, uuid4

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.models.document import Document
from app.db.models.document_chunk import DocumentChunk
from app.services.documents.storage import DocumentStorage
from app.services.documents.extractors.base import DocumentExtractionError
from app.services.documents.extractors.service import (
    DocumentExtractionService,
)
from app.services.documents.validation import DocumentValidationError
from app.services.documents.chunking import DocumentChunkingService
from app.services.document_chunk_persistence_service import (
    DocumentChunkPersistenceService,
)
from app.services.document_embedding_service import (
    DocumentEmbeddingService,
)
from app.services.document_processing_lease import (
    DocumentLeaseOwnershipError,
    lock_and_validate_document_lease,
)


logger = logging.getLogger(__name__)

GENERIC_PROCESSING_ERROR_MESSAGE = (
    "Document processing failed unexpectedly. Please retry processing."
)
MISSING_STORAGE_FILE_ERROR_MESSAGE = (
    "The stored document file could not be found. Please re-upload the document."
)


def _to_user_facing_processing_error(exc: Exception) -> str:
    """Map an exception to a safe, user-facing processing error message."""
    if isinstance(
        exc,
        (
            DocumentExtractionError,
            DocumentProcessingError,
            DocumentValidationError,
        ),
    ):
        message = str(exc).strip()
        return (message or GENERIC_PROCESSING_ERROR_MESSAGE)[:4000]

    if isinstance(exc, FileNotFoundError):
        return MISSING_STORAGE_FILE_ERROR_MESSAGE

    return GENERIC_PROCESSING_ERROR_MESSAGE


class DocumentNotFoundError(Exception):
    """Raised when the requested document does not exist."""


class DocumentAlreadyProcessingError(Exception):
    """Raised when another worker is already processing the document."""


class DocumentAlreadyProcessedError(Exception):
    """Raised when the document has already been processed."""


class DocumentProcessingError(Exception):
    """Raised when document processing fails."""


@dataclass(frozen=True)
class DocumentProcessingResult:
    document_id: UUID
    chunks_persisted: int
    embeddings_generated: int
    reused_existing_chunks: bool
    processing_status: str


class DocumentProcessingService:
    """Coordinate extraction, chunking, persistence, and embedding."""

    def __init__(
        self,
        storage: DocumentStorage,
        extraction_service: DocumentExtractionService,
        chunking_service: DocumentChunkingService,
        chunk_persistence_service: DocumentChunkPersistenceService,
        embedding_service: DocumentEmbeddingService,
    ) -> None:
        self.storage = storage
        self.extraction_service = extraction_service
        self.chunking_service = chunking_service
        self.chunk_persistence_service = chunk_persistence_service
        self.embedding_service = embedding_service

    def _claim_document(
        self,
        db: Session,
        document_id: UUID,
    ) -> UUID:
        """
        Acquire or reclaim a document-processing lease.

        Returns the unique claim token assigned to this worker.
        """

        document = (
            db.query(Document)
            .filter(Document.id == document_id)
            .with_for_update()
            .first()
        )

        if document is None:
            raise DocumentNotFoundError(
                f"Document {document_id} was not found."
            )

        if document.processing_status == "completed":
            raise DocumentAlreadyProcessedError(
                f"Document {document_id} has already been processed."
            )

        # Get current time from the database.
        database_now = db.query(func.now()).scalar()

        if document.processing_status == "processing":
            lease_expiry = database_now - timedelta(
                seconds=settings.document_processing_lease_seconds
            )

            lease_is_expired = (
                document.processing_started_at is None
                or document.processing_started_at <= lease_expiry
            )

            if not lease_is_expired:
                raise DocumentAlreadyProcessingError(
                    f"Document {document_id} is currently being processed."
                )

        elif document.processing_status not in {"pending", "failed"}:
            raise DocumentProcessingError(
                f"Document cannot be processed from status "
                f"'{document.processing_status}'."
            )

        # Generate a unique token for this worker.
        claim_token = uuid4()

        document.processing_status = "processing"
        document.processing_started_at = database_now
        document.processing_claim_token = claim_token
        document.processing_error = None

        db.commit()

        return claim_token

    def process_document(
        self,
        db: Session,
        document_id: UUID,
    ) -> DocumentProcessingResult:
        """
        Process a document while enforcing lease ownership.

        A worker must retain its claim token to persist chunks,
        embeddings, and the final processing status.
        """

        # Acquire a lease and obtain this worker's unique token.
        claim_token = self._claim_document(db, document_id)

        try:
            # Check whether chunks already exist.
            existing_chunks = (
                db.query(DocumentChunk.id)
                .filter(DocumentChunk.document_id == document_id)
                .count()
            )

            reused_existing_chunks = existing_chunks > 0
            chunks_persisted = 0

            # Extract and persist chunks only when they do not exist.
            if not reused_existing_chunks:
                document = (
                    db.query(Document)
                    .filter(Document.id == document_id)
                    .first()
                )

                if document is None:
                    raise DocumentNotFoundError(
                        f"Document {document_id} was not found."
                    )

                content = self.storage.read_file(document.storage_path)

                sections = self.extraction_service.extract(
                    filename=document.filename,
                    content=content,
                )

                chunks = self.chunking_service.chunk_sections(sections)

                if not chunks:
                    raise DocumentProcessingError(
                        "Document extraction produced no usable text chunks."
                    )

                chunks_persisted = (
                    self.chunk_persistence_service.persist_document_chunks(
                        db=db,
                        document_id=document_id,
                        claim_token=claim_token,
                        chunks=chunks,
                    )
                )

            # Generate embeddings using the same ownership token.
            embeddings_generated = (
                self.embedding_service.embed_document_chunks(
                    db=db,
                    document_id=document_id,
                    claim_token=claim_token,
                )
            )

            # Verify that no chunks remain without embeddings.
            unembedded_chunks = (
                db.query(DocumentChunk.id)
                .filter(
                    DocumentChunk.document_id == document_id,
                    DocumentChunk.embedding.is_(None),
                )
                .count()
            )

            if unembedded_chunks > 0:
                raise DocumentProcessingError(
                    f"{unembedded_chunks} document chunks remain unembedded."
                )

            # Lock the document and verify ownership before completion.
            completed_document = lock_and_validate_document_lease(
                db=db,
                document_id=document_id,
                claim_token=claim_token,
            )

            completed_document.processing_status = "completed"
            completed_document.processing_error = None
            completed_document.processing_started_at = None
            completed_document.processing_claim_token = None

            db.commit()

            return DocumentProcessingResult(
                document_id=document_id,
                chunks_persisted=chunks_persisted,
                embeddings_generated=embeddings_generated,
                reused_existing_chunks=reused_existing_chunks,
                processing_status="completed",
            )

        except Exception as exc:
            db.rollback()

            # A worker that has lost ownership must never mark
            # the document failed.
            if isinstance(exc, DocumentLeaseOwnershipError):
                raise

            try:
                failed_document = lock_and_validate_document_lease(
                    db=db,
                    document_id=document_id,
                    claim_token=claim_token,
                )
            except DocumentLeaseOwnershipError as ownership_error:
                db.rollback()
                raise ownership_error from exc

            logger.exception(
                "Document processing failed for document %s",
                document_id,
            )

            failed_document.processing_status = "failed"
            failed_document.processing_error = _to_user_facing_processing_error(exc)
            failed_document.processing_started_at = None
            failed_document.processing_claim_token = None

            db.commit()

            if isinstance(exc, DocumentProcessingError):
                raise

            raise DocumentProcessingError(
                f"Processing failed for document {document_id}."
            ) from exc
