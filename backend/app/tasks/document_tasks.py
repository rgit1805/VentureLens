import logging
from uuid import UUID

import httpx
from google.genai.errors import APIError

from app.ai.embeddings.gemini import GeminiEmbeddingProvider
from app.ai.embeddings.service import EmbeddingService
from app.core.celery_app import celery_app
from app.db.session import SessionLocal
from app.services.document_chunk_persistence_service import (
    DocumentChunkPersistenceService,
)
from app.services.document_embedding_service import (
    DocumentEmbeddingService,
)
from app.services.document_processing_lease import (
    DocumentLeaseOwnershipError,
)
from app.services.document_processing_service import (
    DocumentAlreadyProcessedError,
    DocumentAlreadyProcessingError,
    DocumentNotFoundError,
    DocumentProcessingService,
)
from app.services.documents.chunking import DocumentChunkingService
from app.services.documents.extractors.base import DocumentExtractionError
from app.services.documents.extractors.service import (
    DocumentExtractionService,
)
from app.services.documents.storage import DocumentStorage
from app.services.documents.validation import DocumentValidationError

logger = logging.getLogger(__name__)

TRANSIENT_HTTP_STATUS_CODES = frozenset({429, 500, 502, 503, 504})
MAX_PROCESSING_RETRIES = 3
RETRY_BACKOFF_BASE_SECONDS = 5
RETRY_BACKOFF_MAX_SECONDS = 60

_NON_RETRYABLE_EXCEPTIONS = (
    DocumentNotFoundError,
    DocumentAlreadyProcessedError,
    DocumentAlreadyProcessingError,
    DocumentLeaseOwnershipError,
    DocumentExtractionError,
    DocumentValidationError,
    ValueError,
    TypeError,
)

_TRANSIENT_NETWORK_EXCEPTIONS = (
    httpx.TimeoutException,
    httpx.ConnectError,
    httpx.ReadError,
    httpx.WriteError,
    httpx.RemoteProtocolError,
    TimeoutError,
    ConnectionError,
)


def is_transient_processing_error(exc: BaseException) -> bool:
    """Return True only for confirmed transient provider/network failures."""

    current: BaseException | None = exc
    visited: set[int] = set()

    while current is not None and id(current) not in visited:
        visited.add(id(current))

        if isinstance(current, _NON_RETRYABLE_EXCEPTIONS):
            return False

        if isinstance(current, APIError):
            return current.code in TRANSIENT_HTTP_STATUS_CODES

        if isinstance(current, _TRANSIENT_NETWORK_EXCEPTIONS):
            return True

        current = current.__cause__

    return False


def calculate_retry_countdown(retries: int) -> int:
    """Compute bounded exponential backoff delay in seconds."""

    return min(
        RETRY_BACKOFF_BASE_SECONDS * (2 ** max(0, retries)),
        RETRY_BACKOFF_MAX_SECONDS,
    )


def build_document_processing_service() -> DocumentProcessingService:
    """Construct the document-processing dependency graph."""

    embedding_provider = GeminiEmbeddingProvider()
    embedding_service = EmbeddingService(embedding_provider)

    return DocumentProcessingService(
        storage=DocumentStorage(),
        extraction_service=DocumentExtractionService(),
        chunking_service=DocumentChunkingService(),
        chunk_persistence_service=DocumentChunkPersistenceService(),
        embedding_service=DocumentEmbeddingService(embedding_service),
    )


@celery_app.task(
    name="app.tasks.document_tasks.process_document",
    bind=True,
    max_retries=MAX_PROCESSING_RETRIES,
    acks_late=True,
    reject_on_worker_lost=True,
)
def process_document(self, document_id: str) -> dict:
    """Process an uploaded document in a Celery worker."""

    try:
        parsed_document_id = UUID(document_id)
    except (ValueError, TypeError, AttributeError) as exc:
        raise ValueError("A valid document UUID is required.") from exc

    processing_service = build_document_processing_service()
    db = SessionLocal()

    try:
        result = processing_service.process_document(
            db=db,
            document_id=parsed_document_id,
        )

        return {
            "document_id": str(result.document_id),
            "chunks_persisted": result.chunks_persisted,
            "embeddings_generated": result.embeddings_generated,
            "reused_existing_chunks": result.reused_existing_chunks,
            "processing_status": result.processing_status,
        }

    except DocumentNotFoundError:
        logger.warning(
            "Skipping processing for deleted or missing document %s",
            parsed_document_id,
        )
        return {
            "document_id": str(parsed_document_id),
            "processing_status": "deleted",
        }

    except DocumentAlreadyProcessedError:
        logger.info(
            "Skipping duplicate task for already completed document %s",
            parsed_document_id,
        )
        return {
            "document_id": str(parsed_document_id),
            "processing_status": "completed",
        }

    except DocumentAlreadyProcessingError:
        logger.info(
            "Skipping duplicate task while document %s has an active lease",
            parsed_document_id,
        )
        return {
            "document_id": str(parsed_document_id),
            "processing_status": "processing",
        }

    except DocumentLeaseOwnershipError:
        logger.warning(
            "Worker lost processing lease for document %s; aborting task",
            parsed_document_id,
        )
        return {
            "document_id": str(parsed_document_id),
            "processing_status": "lease_lost",
        }

    except Exception as exc:
        if (
            is_transient_processing_error(exc)
            and self.request.retries < self.max_retries
        ):
            countdown = calculate_retry_countdown(self.request.retries)
            logger.warning(
                "Transient processing failure for document %s "
                "(retry %d/%d in %ds)",
                parsed_document_id,
                self.request.retries + 1,
                self.max_retries,
                countdown,
            )
            raise self.retry(exc=exc, countdown=countdown)

        raise

    finally:
        db.close()
