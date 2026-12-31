from uuid import uuid4

import pytest

from app.ai.embeddings.service import EmbeddingService
from app.db.models.document import Document
from app.db.models.document_chunk import DocumentChunk
from app.db.models.startup import Startup
from app.db.models.user import User
from app.services.document_chunk_persistence_service import (
    DocumentChunkPersistenceService,
)
from app.services.document_embedding_service import DocumentEmbeddingService
from app.services.document_processing_service import (
    DocumentProcessingError,
    DocumentProcessingService,
)
from app.services.documents.chunking import DocumentChunkingService
from app.services.documents.extractors.service import (
    DocumentExtractionService,
)
from app.services.documents.storage import DocumentStorage


class FailOnceEmbeddingProvider:
    """Fail on the first request, then return deterministic 768D vectors."""

    def __init__(self):
        self.calls = 0

    def embed_text(self, text: str) -> list[float]:
        self.calls += 1

        if self.calls == 1:
            raise RuntimeError("Simulated temporary embedding outage")

        seed = sum(ord(character) for character in text)

        return [
            float((seed + index) % 1000) / 1000
            for index in range(768)
        ]


def test_failed_embedding_can_be_retried_without_recreating_chunks(
    db_session,
    tmp_path,
):
    # 1. Create a real document file in temporary storage.
    storage = DocumentStorage(storage_dir=tmp_path)

    content = (
        "VentureLens retry integration test.\n"
        "The company develops artificial intelligence software.\n"
        "Its business model combines subscriptions and enterprise licensing.\n"
        "The company plans to expand into additional markets.\n"
    ).encode("utf-8")

    stored_file = storage.save_file(
        filename="retry-test.txt",
        content=content,
    )

    # 2. Create the database ownership hierarchy.
    user = User(
        email=f"retry-{uuid4()}@example.com",
        password_hash="test-hash",
    )
    db_session.add(user)
    db_session.flush()

    startup = Startup(
        owner_id=user.id,
        name="Retry Integration Test Startup",
        industry="Artificial Intelligence",
        stage="Seed",
    )
    db_session.add(startup)
    db_session.flush()

    document = Document(
        startup_id=startup.id,
        filename="retry-test.txt",
        file_type=stored_file.file_type,
        storage_path=stored_file.storage_path,
        processing_status="pending",
    )
    db_session.add(document)
    db_session.commit()

    document_id = document.id

    # 3. Construct the real processing pipeline with a controlled provider.
    provider = FailOnceEmbeddingProvider()

    embedding_service = EmbeddingService(
        provider=provider,
        expected_dimension=768,
    )

    processing_service = DocumentProcessingService(
        storage=storage,
        extraction_service=DocumentExtractionService(),
        chunking_service=DocumentChunkingService(
            chunk_size_chars=1200,
            overlap_chars=200,
        ),
        chunk_persistence_service=DocumentChunkPersistenceService(),
        embedding_service=DocumentEmbeddingService(
            embedding_service=embedding_service,
        ),
    )

    # 4. First attempt: embedding generation deliberately fails.
    with pytest.raises(
        DocumentProcessingError,
        match="Processing failed",
    ):
        processing_service.process_document(
            db=db_session,
            document_id=document_id,
        )

    # 5. Verify failure state and preserved chunks in PostgreSQL.
    db_session.expire_all()

    failed_document = db_session.get(Document, document_id)

    assert failed_document is not None
    assert failed_document.processing_status == "failed"
    assert (
        failed_document.processing_error
        == "Document processing failed unexpectedly. Please retry processing."
    )
    assert "Simulated temporary embedding outage" not in (
        failed_document.processing_error
    )

    first_attempt_chunks = (
        db_session.query(DocumentChunk)
        .filter(DocumentChunk.document_id == document_id)
        .order_by(DocumentChunk.chunk_index)
        .all()
    )

    assert len(first_attempt_chunks) > 0
    assert all(chunk.embedding is None for chunk in first_attempt_chunks)

    original_chunk_ids = {
        chunk.id for chunk in first_attempt_chunks
    }

    # 6. Second attempt: the same provider now succeeds.
    retry_result = processing_service.process_document(
        db=db_session,
        document_id=document_id,
    )

    assert retry_result.processing_status == "completed"
    assert retry_result.reused_existing_chunks is True
    assert retry_result.chunks_persisted == 0
    assert retry_result.embeddings_generated == len(original_chunk_ids)

    # 7. Verify final database state.
    db_session.expire_all()

    completed_document = db_session.get(Document, document_id)

    assert completed_document.processing_status == "completed"
    assert completed_document.processing_error is None

    final_chunks = (
        db_session.query(DocumentChunk)
        .filter(DocumentChunk.document_id == document_id)
        .order_by(DocumentChunk.chunk_index)
        .all()
    )

    assert len(final_chunks) == len(original_chunk_ids)

    # The retry must reuse the original chunks, not replace them.
    assert {chunk.id for chunk in final_chunks} == original_chunk_ids

    for chunk in final_chunks:
        assert chunk.embedding is not None
        assert len(chunk.embedding) == 768

    assert provider.calls == 2
