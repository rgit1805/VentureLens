
from uuid import UUID

from app.ai.embeddings.gemini import GeminiEmbeddingProvider
from app.ai.embeddings.service import EmbeddingService
from app.db.session import SessionLocal
from app.services.document_chunk_persistence_service import (
    DocumentChunkPersistenceService,
)
from app.services.document_embedding_service import (
    DocumentEmbeddingService,
)
from app.services.document_processing_service import (
    DocumentProcessingService,
)
from app.services.documents.chunking import DocumentChunkingService
from app.services.documents.extractors.service import (
    DocumentExtractionService,
)
from app.services.documents.storage import DocumentStorage
from app.core.celery_app import celery_app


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
)
def process_document(document_id: str) -> dict:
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
    finally:
        db.close()
