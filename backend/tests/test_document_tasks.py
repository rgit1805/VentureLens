from types import SimpleNamespace
from unittest.mock import MagicMock, patch
from uuid import uuid4

import pytest

import app.tasks.document_tasks as document_tasks


def test_rejects_invalid_uuid_before_creating_dependencies():
    with (
        patch.object(
            document_tasks,
            "build_document_processing_service",
        ) as build_service,
        patch.object(document_tasks, "SessionLocal") as session_factory,
    ):
        with pytest.raises(
            ValueError,
            match="A valid document UUID is required.",
        ):
            document_tasks.process_document("invalid-uuid")

    build_service.assert_not_called()
    session_factory.assert_not_called()


@pytest.mark.parametrize("document_id", [None, "", "not-a-uuid"])
def test_rejects_invalid_uuid_values(document_id):
    with (
        patch.object(
            document_tasks,
            "build_document_processing_service",
        ) as build_service,
        patch.object(document_tasks, "SessionLocal") as session_factory,
    ):
        with pytest.raises(ValueError):
            document_tasks.process_document(document_id)

    build_service.assert_not_called()
    session_factory.assert_not_called()


def test_process_document_returns_serializable_result():
    document_id = uuid4()
    db = MagicMock()

    processing_result = SimpleNamespace(
        document_id=document_id,
        chunks_persisted=3,
        embeddings_generated=3,
        reused_existing_chunks=False,
        processing_status="completed",
    )

    processing_service = MagicMock()
    processing_service.process_document.return_value = processing_result

    with (
        patch.object(
            document_tasks,
            "build_document_processing_service",
            return_value=processing_service,
        ) as build_service,
        patch.object(
            document_tasks,
            "SessionLocal",
            return_value=db,
        ) as session_factory,
    ):
        result = document_tasks.process_document(str(document_id))

    assert result == {
        "document_id": str(document_id),
        "chunks_persisted": 3,
        "embeddings_generated": 3,
        "reused_existing_chunks": False,
        "processing_status": "completed",
    }

    build_service.assert_called_once_with()
    session_factory.assert_called_once_with()

    processing_service.process_document.assert_called_once_with(
        db=db,
        document_id=document_id,
    )

    db.close.assert_called_once()


def test_database_session_closes_when_processing_fails():
    document_id = uuid4()
    db = MagicMock()

    processing_service = MagicMock()
    processing_service.process_document.side_effect = RuntimeError(
        "Simulated processing failure"
    )

    with (
        patch.object(
            document_tasks,
            "build_document_processing_service",
            return_value=processing_service,
        ),
        patch.object(
            document_tasks,
            "SessionLocal",
            return_value=db,
        ),
    ):
        with pytest.raises(
            RuntimeError,
            match="Simulated processing failure",
        ):
            document_tasks.process_document(str(document_id))

    db.close.assert_called_once()


def test_build_document_processing_service_wires_dependencies():
    with (
        patch.object(
            document_tasks,
            "GeminiEmbeddingProvider",
        ) as provider_factory,
        patch.object(
            document_tasks,
            "EmbeddingService",
        ) as embedding_factory,
        patch.object(
            document_tasks,
            "DocumentStorage",
        ) as storage_factory,
        patch.object(
            document_tasks,
            "DocumentExtractionService",
        ) as extraction_factory,
        patch.object(
            document_tasks,
            "DocumentChunkingService",
        ) as chunking_factory,
        patch.object(
            document_tasks,
            "DocumentChunkPersistenceService",
        ) as persistence_factory,
        patch.object(
            document_tasks,
            "DocumentEmbeddingService",
        ) as document_embedding_factory,
        patch.object(
            document_tasks,
            "DocumentProcessingService",
        ) as processing_factory,
    ):
        result = document_tasks.build_document_processing_service()

    provider = provider_factory.return_value
    embedding_service = embedding_factory.return_value
    storage = storage_factory.return_value
    extraction = extraction_factory.return_value
    chunking = chunking_factory.return_value
    persistence = persistence_factory.return_value
    document_embedding = document_embedding_factory.return_value

    embedding_factory.assert_called_once_with(provider)

    document_embedding_factory.assert_called_once_with(
        embedding_service
    )

    processing_factory.assert_called_once_with(
        storage=storage,
        extraction_service=extraction,
        chunking_service=chunking,
        chunk_persistence_service=persistence,
        embedding_service=document_embedding,
    )

    assert result is processing_factory.return_value
