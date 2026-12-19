
from concurrent.futures import ThreadPoolExecutor
from threading import Event
from uuid import uuid4

import pytest
from sqlalchemy import delete
from sqlalchemy.orm import Session, sessionmaker

from app.ai.embeddings.service import EmbeddingService
from app.db.models.document import Document
from app.db.models.document_chunk import DocumentChunk
from app.db.models.startup import Startup
from app.db.models.user import User
from app.services.document_processing_service import (
    DocumentAlreadyProcessingError,
    DocumentProcessingService,
)
from app.services.document_chunk_persistence_service import (
    DocumentChunkPersistenceService,
)
from app.services.document_embedding_service import (
    DocumentEmbeddingService,
)
from app.services.documents.chunking import DocumentChunkingService
from app.services.documents.extractors.service import (
    DocumentExtractionService,
)
from app.services.documents.storage import DocumentStorage


class DeterministicEmbeddingProvider:
    def embed_text(self, text: str) -> list[float]:
        return [0.1] * 768


class BlockingStorage:
    def __init__(self, storage, started, release):
        self.storage = storage
        self.started = started
        self.release = release

    def read_file(self, storage_path):
        self.started.set()

        if not self.release.wait(timeout=15):
            raise TimeoutError("Test did not release the storage read.")

        return self.storage.read_file(storage_path)


def build_processing_service(storage):
    embedding_service = EmbeddingService(
        DeterministicEmbeddingProvider()
    )

    return DocumentProcessingService(
        storage=storage,
        extraction_service=DocumentExtractionService(),
        chunking_service=DocumentChunkingService(),
        chunk_persistence_service=DocumentChunkPersistenceService(),
        embedding_service=DocumentEmbeddingService(embedding_service),
    )


def test_two_workers_cannot_process_the_same_document(
    test_engine,
    tmp_path,
):
    SessionFactory = sessionmaker(
        bind=test_engine,
        expire_on_commit=False,
    )

    document_id = None
    startup_id = None
    user_id = None

    storage = DocumentStorage(storage_dir=tmp_path)
    stored_document = storage.save_file(
        filename="concurrency_test.txt",
        content=(
            b"VentureLens concurrency testing. "
            b"This document checks duplicate processing."
        ),
    )

    started = Event()
    release = Event()

    try:
        # Create and commit records so independent sessions can see them.
        with SessionFactory() as setup_db:
            user = User(
                email=f"concurrency-{uuid4()}@example.test",
                password_hash="test-hash",
            )
            setup_db.add(user)
            setup_db.flush()

            startup = Startup(
                owner_id=user.id,
                name="Concurrency Test Startup",
            )
            setup_db.add(startup)
            setup_db.flush()

            document = Document(
                startup_id=startup.id,
                filename="concurrency_test.txt",
                file_type="txt",
                storage_path=stored_document.storage_path,
                processing_status="pending",
            )
            setup_db.add(document)
            setup_db.commit()

            user_id = user.id
            startup_id = startup.id
            document_id = document.id

        blocking_storage = BlockingStorage(
            storage=storage,
            started=started,
            release=release,
        )

        processing_service = build_processing_service(
            blocking_storage
        )

        def run_first_worker():
            with SessionFactory() as worker_db:
                return processing_service.process_document(
                    db=worker_db,
                    document_id=document_id,
                )

        with ThreadPoolExecutor(max_workers=1) as executor:
            first_worker = executor.submit(run_first_worker)

            # Wait until worker A has claimed the document.
            assert started.wait(timeout=10), (
                "First worker did not reach the storage read."
            )

            # Worker B uses a completely independent DB session.
            with SessionFactory() as second_worker_db:
                with pytest.raises(DocumentAlreadyProcessingError):
                    processing_service.process_document(
                        db=second_worker_db,
                        document_id=document_id,
                    )

            # Let worker A finish the actual processing.
            release.set()

            result = first_worker.result(timeout=20)

        assert result.processing_status == "completed"

        with SessionFactory() as verification_db:
            final_document = verification_db.get(
                Document,
                document_id,
            )

            assert final_document.processing_status == "completed"
            assert final_document.processing_error is None

            chunks = (
                verification_db.query(DocumentChunk)
                .filter(
                    DocumentChunk.document_id == document_id
                )
                .all()
            )

            assert len(chunks) > 0
            assert all(chunk.embedding is not None for chunk in chunks)

    finally:
        # Never leave the first worker blocked, even if an assertion fails.
        release.set()

        # Delete committed test data in foreign-key dependency order.
        if document_id is not None:
            with SessionFactory() as cleanup_db:
                cleanup_db.execute(
                    delete(DocumentChunk).where(
                        DocumentChunk.document_id == document_id
                    )
                )
                cleanup_db.execute(
                    delete(Document).where(
                        Document.id == document_id
                    )
                )
                cleanup_db.commit()

        if startup_id is not None:
            with SessionFactory() as cleanup_db:
                cleanup_db.execute(
                    delete(Startup).where(
                        Startup.id == startup_id
                    )
                )
                cleanup_db.commit()

        if user_id is not None:
            with SessionFactory() as cleanup_db:
                cleanup_db.execute(
                    delete(User).where(User.id == user_id)
                )
                cleanup_db.commit()

        storage.delete_file(stored_document.storage_path)
