from types import SimpleNamespace
from unittest.mock import MagicMock, patch
from uuid import uuid4

import httpx
import pytest
from celery.exceptions import Retry
from google.genai.errors import APIError

import app.tasks.document_tasks as document_tasks
from app.services.document_processing_lease import DocumentLeaseOwnershipError
from app.services.document_processing_service import (
    DocumentAlreadyProcessedError,
    DocumentAlreadyProcessingError,
    DocumentNotFoundError,
    DocumentProcessingError,
)
from app.services.documents.extractors.base import DocumentExtractionError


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


def test_task_acknowledgement_and_retry_configuration():
    task = document_tasks.process_document

    assert task.acks_late is True
    assert task.reject_on_worker_lost is True
    assert task.max_retries == 3


@pytest.mark.parametrize("status_code", [429, 500, 502, 503, 504])
def test_retries_on_transient_gemini_api_errors(status_code):
    document_id = uuid4()
    db = MagicMock()
    provider_error = APIError(status_code, {"error": {"message": "transient"}})
    wrapped_error = DocumentProcessingError(
        f"Processing failed for document {document_id}."
    )
    wrapped_error.__cause__ = provider_error

    processing_service = MagicMock()
    processing_service.process_document.side_effect = wrapped_error

    retry_exc = Retry("retrying", exc=wrapped_error)

    with (
        patch.object(
            document_tasks,
            "build_document_processing_service",
            return_value=processing_service,
        ),
        patch.object(document_tasks, "SessionLocal", return_value=db),
        patch.object(
            document_tasks.process_document,
            "retry",
            side_effect=retry_exc,
        ) as retry_mock,
    ):
        document_tasks.process_document.push_request(retries=0)
        try:
            with pytest.raises(Retry):
                document_tasks.process_document(str(document_id))
        finally:
            document_tasks.process_document.pop_request()

    retry_mock.assert_called_once_with(exc=wrapped_error, countdown=5)
    db.close.assert_called_once()


@pytest.mark.parametrize(
    "network_error",
    [
        httpx.ConnectError("connection refused"),
        httpx.ReadTimeout("timed out"),
        ConnectionError("reset"),
        TimeoutError("timeout"),
    ],
)
def test_retries_on_transient_network_and_timeout_errors(network_error):
    wrapped_error = DocumentProcessingError("Processing failed.")
    wrapped_error.__cause__ = network_error

    assert document_tasks.is_transient_processing_error(wrapped_error) is True


def test_exponential_backoff_is_bounded():
    assert document_tasks.calculate_retry_countdown(0) == 5
    assert document_tasks.calculate_retry_countdown(1) == 10
    assert document_tasks.calculate_retry_countdown(2) == 20
    assert document_tasks.calculate_retry_countdown(10) == 60


def test_retry_exhaustion_raises_instead_of_looping():
    document_id = uuid4()
    db = MagicMock()
    provider_error = APIError(503, {"error": {"message": "unavailable"}})
    wrapped_error = DocumentProcessingError("Processing failed.")
    wrapped_error.__cause__ = provider_error

    processing_service = MagicMock()
    processing_service.process_document.side_effect = wrapped_error

    with (
        patch.object(
            document_tasks,
            "build_document_processing_service",
            return_value=processing_service,
        ),
        patch.object(document_tasks, "SessionLocal", return_value=db),
        patch.object(document_tasks.process_document, "retry") as retry_mock,
    ):
        document_tasks.process_document.push_request(retries=3)
        try:
            with pytest.raises(DocumentProcessingError):
                document_tasks.process_document(str(document_id))
        finally:
            document_tasks.process_document.pop_request()

    retry_mock.assert_not_called()
    db.close.assert_called_once()


@pytest.mark.parametrize(
    "permanent_error",
    [
        DocumentExtractionError("Password-protected PDFs are not supported."),
        APIError(400, {"error": {"message": "bad request"}}),
        APIError(401, {"error": {"message": "unauthorized"}}),
        APIError(403, {"error": {"message": "forbidden"}}),
        ValueError("GEMINI_API_KEY is not configured."),
        RuntimeError("Unknown error"),
    ],
)
def test_permanent_and_unclassified_errors_do_not_retry(permanent_error):
    document_id = uuid4()
    db = MagicMock()
    wrapped_error = DocumentProcessingError("Processing failed.")
    wrapped_error.__cause__ = permanent_error

    processing_service = MagicMock()
    processing_service.process_document.side_effect = wrapped_error

    with (
        patch.object(
            document_tasks,
            "build_document_processing_service",
            return_value=processing_service,
        ),
        patch.object(document_tasks, "SessionLocal", return_value=db),
        patch.object(document_tasks.process_document, "retry") as retry_mock,
    ):
        with pytest.raises(DocumentProcessingError):
            document_tasks.process_document(str(document_id))

    retry_mock.assert_not_called()
    db.close.assert_called_once()


@pytest.mark.parametrize(
    ("exc_factory", "expected_status"),
    [
        (lambda doc_id: DocumentNotFoundError(f"missing {doc_id}"), "deleted"),
        (
            lambda doc_id: DocumentAlreadyProcessedError(f"done {doc_id}"),
            "completed",
        ),
        (
            lambda doc_id: DocumentAlreadyProcessingError(f"busy {doc_id}"),
            "processing",
        ),
        (
            lambda doc_id: DocumentLeaseOwnershipError(f"lost {doc_id}"),
            "lease_lost",
        ),
    ],
)
def test_idempotent_and_deleted_document_exceptions_exit_cleanly(
    exc_factory,
    expected_status,
):
    document_id = uuid4()
    db = MagicMock()
    processing_service = MagicMock()
    processing_service.process_document.side_effect = exc_factory(document_id)

    with (
        patch.object(
            document_tasks,
            "build_document_processing_service",
            return_value=processing_service,
        ),
        patch.object(document_tasks, "SessionLocal", return_value=db),
        patch.object(document_tasks.process_document, "retry") as retry_mock,
    ):
        result = document_tasks.process_document(str(document_id))

    assert result == {
        "document_id": str(document_id),
        "processing_status": expected_status,
    }
    retry_mock.assert_not_called()
    db.close.assert_called_once()
