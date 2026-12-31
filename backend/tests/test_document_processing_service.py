
from types import SimpleNamespace
from uuid import uuid4
from unittest.mock import MagicMock
from datetime import datetime, timezone

import pytest

from app.db.models.document import Document

from app.services.document_processing_service import (
    DocumentProcessingService,
    DocumentNotFoundError,
    DocumentProcessingError,
    DocumentAlreadyProcessingError,
    DocumentAlreadyProcessedError,
)
from app.services.document_processing_lease import DocumentLeaseOwnershipError


def build_processing_service(
    existing_chunks=0,
    unembedded_chunks=0,
):
    document_id = uuid4()

    document = SimpleNamespace(
        id=document_id,
        filename="report.txt",
        storage_path="storage/report.txt",
        processing_status="pending",
        processing_error=None,
        processing_started_at=None,
        processing_claim_token=None,
    )

    db = MagicMock()

    database_now = datetime.now(timezone.utc)

    time_query = MagicMock()
    time_query.scalar.return_value = database_now

    document_query = MagicMock()
    document_query.filter.return_value.first.return_value = document

    # Support SELECT FOR UPDATE queries.
    document_query.filter.return_value.with_for_update.return_value.first.return_value = (
        document
    )

    chunk_query = MagicMock()
    chunk_query.filter.return_value.count.side_effect = [
        existing_chunks,
        unembedded_chunks,
    ]

    def query_side_effect(model):
        if model is Document:
            return document_query

        if getattr(model, "name", None) == "now":
            return time_query

        return chunk_query

    db.query.side_effect = query_side_effect

    storage = MagicMock()
    storage.read_file.return_value = b"VentureLens document content"

    extraction_service = MagicMock()
    extraction_service.extract.return_value = [
        SimpleNamespace(
            text="VentureLens investment report",
            page_number=1,
            source_location="page:1",
        )
    ]

    chunking_service = MagicMock()
    chunking_service.chunk_sections.return_value = [
        SimpleNamespace(
            chunk_index=0,
            content="VentureLens investment report",
            page_number=1,
            source_location="page:1",
        )
    ]

    chunk_persistence_service = MagicMock()
    chunk_persistence_service.persist_document_chunks.return_value = 1

    embedding_service = MagicMock()
    embedding_service.embed_document_chunks.return_value = 1

    service = DocumentProcessingService(
        storage=storage,
        extraction_service=extraction_service,
        chunking_service=chunking_service,
        chunk_persistence_service=chunk_persistence_service,
        embedding_service=embedding_service,
    )

    return {
        "service": service,
        "db": db,
        "document": document,
        "document_id": document_id,
        "document_query": document_query,
        "storage": storage,
        "extraction": extraction_service,
        "chunking": chunking_service,
        "persistence": chunk_persistence_service,
        "embedding": embedding_service,
    }


def test_processes_document_successfully():
    context = build_processing_service()

    result = context["service"].process_document(
        context["db"],
        context["document_id"],
    )

    assert result.document_id == context["document_id"]
    assert result.chunks_persisted == 1
    assert result.embeddings_generated == 1
    assert result.reused_existing_chunks is False
    assert result.processing_status == "completed"

    assert context["document"].processing_status == "completed"
    assert context["document"].processing_error is None

    context["storage"].read_file.assert_called_once()
    context["extraction"].extract.assert_called_once()
    context["chunking"].chunk_sections.assert_called_once()
    context["persistence"].persist_document_chunks.assert_called_once()
    context["embedding"].embed_document_chunks.assert_called_once()


def test_raises_error_when_document_does_not_exist():
    context = build_processing_service()

    context[
        "document_query"
    ].filter.return_value.with_for_update.return_value.first.return_value = None

    with pytest.raises(DocumentNotFoundError):
        context["service"].process_document(
            context["db"],
            context["document_id"],
        )

    context["storage"].read_file.assert_not_called()
    context["db"].commit.assert_not_called()


def test_marks_document_failed_when_storage_read_fails():
    context = build_processing_service()

    context["storage"].read_file.side_effect = FileNotFoundError(
        "Stored file is missing"
    )

    with pytest.raises(DocumentProcessingError):
        context["service"].process_document(
            context["db"],
            context["document_id"],
        )

    assert context["document"].processing_status == "failed"
    assert (
        context["document"].processing_error
        == "The stored document file could not be found. Please re-upload the document."
    )
    assert "FileNotFoundError" not in context["document"].processing_error
    assert "Stored file is missing" not in context["document"].processing_error

    context["db"].rollback.assert_called_once()


def test_rejects_document_with_no_generated_chunks():
    context = build_processing_service()

    context["chunking"].chunk_sections.return_value = []

    with pytest.raises(
        DocumentProcessingError,
        match="no usable text chunks",
    ):
        context["service"].process_document(
            context["db"],
            context["document_id"],
        )

    assert context["document"].processing_status == "failed"
    context["persistence"].persist_document_chunks.assert_not_called()
    context["embedding"].embed_document_chunks.assert_not_called()


def test_marks_document_failed_when_chunk_persistence_fails():
    context = build_processing_service()

    context["persistence"].persist_document_chunks.side_effect = RuntimeError(
        "Database insert failed"
    )

    with pytest.raises(DocumentProcessingError):
        context["service"].process_document(
            context["db"],
            context["document_id"],
        )

    assert context["document"].processing_status == "failed"
    context["embedding"].embed_document_chunks.assert_not_called()


def test_preserves_chunks_when_embedding_generation_fails():
    context = build_processing_service()

    context["embedding"].embed_document_chunks.side_effect = RuntimeError(
        "Embedding provider unavailable"
    )

    with pytest.raises(DocumentProcessingError):
        context["service"].process_document(
            context["db"],
            context["document_id"],
        )

    assert context["document"].processing_status == "failed"

    context["persistence"].persist_document_chunks.assert_called_once()
    context["db"].rollback.assert_called_once()


def test_retry_reuses_existing_chunks():
    context = build_processing_service(
        existing_chunks=3,
        unembedded_chunks=0,
    )

    context["embedding"].embed_document_chunks.return_value = 3

    result = context["service"].process_document(
        context["db"],
        context["document_id"],
    )

    assert result.reused_existing_chunks is True
    assert result.chunks_persisted == 0
    assert result.embeddings_generated == 3
    assert result.processing_status == "completed"

    context["storage"].read_file.assert_not_called()
    context["extraction"].extract.assert_not_called()
    context["chunking"].chunk_sections.assert_not_called()
    context["persistence"].persist_document_chunks.assert_not_called()


def test_already_embedded_document_does_not_regenerate_embeddings():
    context = build_processing_service(
        existing_chunks=3,
        unembedded_chunks=0,
    )

    context["embedding"].embed_document_chunks.return_value = 0

    result = context["service"].process_document(
        context["db"],
        context["document_id"],
    )

    assert result.embeddings_generated == 0
    assert result.reused_existing_chunks is True
    assert result.processing_status == "completed"

    context["embedding"].embed_document_chunks.assert_called_once()


def test_rejects_document_already_being_processed():
    from datetime import datetime, timezone

    context = build_processing_service()

    context["document"].processing_status = "processing"
    context["document"].processing_started_at = datetime.now(timezone.utc)
    context["document"].processing_claim_token = uuid4()

    with pytest.raises(DocumentAlreadyProcessingError):
        context["service"].process_document(
            context["db"],
            context["document_id"],
        )

    context["storage"].read_file.assert_not_called()
    context["db"].commit.assert_not_called()

def test_rejects_already_completed_document():
    context = build_processing_service()

    context["document"].processing_status = "completed"

    with pytest.raises(DocumentAlreadyProcessedError):
        context["service"].process_document(
            context["db"],
            context["document_id"],
        )

    context["storage"].read_file.assert_not_called()
    context["db"].commit.assert_not_called()

def test_stale_worker_cannot_mark_document_completed(monkeypatch):
    context = build_processing_service()

    def reject_stale_worker(*args, **kwargs):
        raise DocumentLeaseOwnershipError("Document lease ownership lost")

    monkeypatch.setattr(
        "app.services.document_processing_service.lock_and_validate_document_lease",
        reject_stale_worker,
    )

    with pytest.raises(DocumentLeaseOwnershipError):
        context["service"].process_document(
            context["db"],
            context["document_id"],
        )

    assert context["document"].processing_status == "processing"
    assert context["document"].processing_claim_token is not None
    context["db"].commit.assert_called_once()


def test_stale_worker_cannot_mark_document_failed(monkeypatch):
    context = build_processing_service()

    context["storage"].read_file.side_effect = RuntimeError(
        "Simulated document storage failure"
    )

    def reject_stale_worker(*args, **kwargs):
        raise DocumentLeaseOwnershipError("Document lease ownership lost")

    monkeypatch.setattr(
        "app.services.document_processing_service.lock_and_validate_document_lease",
        reject_stale_worker,
    )

    with pytest.raises(DocumentLeaseOwnershipError):
        context["service"].process_document(
            context["db"],
            context["document_id"],
        )

    assert context["document"].processing_status == "processing"
    assert context["document"].processing_claim_token is not None
    context["db"].commit.assert_called_once()


@pytest.mark.parametrize(
    "raw_error",
    [
        RuntimeError("postgres://user:secret@db:5432/venturelens failed"),
        OSError(r"Permission denied: C:\VentureLens\backend\storage\abc.pdf"),
    ],
)
def test_unexpected_errors_store_generic_message_and_preserve_cause(
    caplog,
    raw_error,
):
    context = build_processing_service()
    context["storage"].read_file.side_effect = raw_error

    with caplog.at_level("ERROR", logger="app.services.document_processing_service"):
        with pytest.raises(DocumentProcessingError) as exc_info:
            context["service"].process_document(
                context["db"],
                context["document_id"],
            )

    stored_error = context["document"].processing_error
    assert (
        stored_error
        == "Document processing failed unexpectedly. Please retry processing."
    )
    assert type(raw_error).__name__ not in stored_error
    assert "secret" not in stored_error
    assert "abc.pdf" not in stored_error
    assert exc_info.value.__cause__ is raw_error
    assert any(
        "Document processing failed for document" in record.message
        for record in caplog.records
    )


def test_transient_api_error_is_sanitized_but_remains_retryable():
    from google.genai.errors import APIError
    from app.tasks.document_tasks import is_transient_processing_error

    context = build_processing_service()
    api_error = APIError(
        503,
        {"error": {"message": "internal quota body api_key=sk-secret"}},
    )
    context["embedding"].embed_document_chunks.side_effect = api_error

    with pytest.raises(DocumentProcessingError) as exc_info:
        context["service"].process_document(
            context["db"],
            context["document_id"],
        )

    stored_error = context["document"].processing_error
    assert (
        stored_error
        == "Document processing failed unexpectedly. Please retry processing."
    )
    assert "sk-secret" not in stored_error
    assert "APIError" not in stored_error
    assert "503" not in stored_error
    assert exc_info.value.__cause__ is api_error
    assert is_transient_processing_error(exc_info.value) is True


def test_user_safe_extraction_error_message_is_preserved():
    from app.services.documents.extractors.base import DocumentExtractionError

    context = build_processing_service()
    context["extraction"].extract.side_effect = DocumentExtractionError(
        "Password-protected PDFs are not supported."
    )

    with pytest.raises(DocumentProcessingError):
        context["service"].process_document(
            context["db"],
            context["document_id"],
        )

    assert (
        context["document"].processing_error
        == "Password-protected PDFs are not supported."
    )