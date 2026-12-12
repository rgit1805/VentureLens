from datetime import timedelta
from app.core.config import settings

from datetime import datetime, timezone
from types import SimpleNamespace
from uuid import uuid4
from unittest.mock import MagicMock

from app.db.models.document import Document
from app.services.document_processing_service import (
    DocumentProcessingService,
    DocumentAlreadyProcessingError,
    DocumentAlreadyProcessedError,
)


def test_claims_pending_document():
    document_id = uuid4()

    document = SimpleNamespace(
        id=document_id,
        processing_status="pending",
        processing_started_at=None,
        processing_claim_token=None,
        processing_error=None,
    )

    database_now = datetime.now(timezone.utc)

    db = MagicMock()

    document_query = MagicMock()
    document_query.filter.return_value.with_for_update.return_value.first.return_value = (
        document
    )

    clock_query = MagicMock()
    clock_query.scalar.return_value = database_now

    db.query.side_effect = [
        document_query,
        clock_query,
    ]

    service = DocumentProcessingService(
        storage=MagicMock(),
        extraction_service=MagicMock(),
        chunking_service=MagicMock(),
        chunk_persistence_service=MagicMock(),
        embedding_service=MagicMock(),
    )

    claim_token = service._claim_document(
        db=db,
        document_id=document_id,
    )

    assert document.processing_status == "processing"
    assert document.processing_started_at == database_now
    assert document.processing_claim_token == claim_token
    assert document.processing_error is None

    assert claim_token is not None
    assert db.commit.call_count == 1

from datetime import datetime, timezone
from types import SimpleNamespace
from uuid import uuid4
from unittest.mock import MagicMock

import pytest

from app.services.document_processing_service import (
    DocumentProcessingService,
    DocumentAlreadyProcessingError,
)


def test_rejects_document_with_active_lease():
    document_id = uuid4()
    existing_token = uuid4()
    database_now = datetime.now(timezone.utc)

    document = SimpleNamespace(
        id=document_id,
        processing_status="processing",
        processing_started_at=database_now,
        processing_claim_token=existing_token,
        processing_error=None,
    )

    db = MagicMock()

    document_query = MagicMock()
    document_query.filter.return_value.with_for_update.return_value.first.return_value = (
        document
    )

    clock_query = MagicMock()
    clock_query.scalar.return_value = database_now

    db.query.side_effect = [
        document_query,
        clock_query,
    ]

    service = DocumentProcessingService(
        storage=MagicMock(),
        extraction_service=MagicMock(),
        chunking_service=MagicMock(),
        chunk_persistence_service=MagicMock(),
        embedding_service=MagicMock(),
    )

    with pytest.raises(DocumentAlreadyProcessingError):
        service._claim_document(
            db=db,
            document_id=document_id,
        )

    assert document.processing_status == "processing"
    assert document.processing_claim_token == existing_token
    assert db.commit.call_count == 0

def test_reclaims_document_with_expired_lease():
    document_id = uuid4()
    old_token = uuid4()
    database_now = datetime.now(timezone.utc)

    expired_timestamp = database_now - timedelta(
        seconds=settings.document_processing_lease_seconds + 60
    )

    document = SimpleNamespace(
        id=document_id,
        processing_status="processing",
        processing_started_at=expired_timestamp,
        processing_claim_token=old_token,
        processing_error="Previous worker failed",
    )

    db = MagicMock()

    document_query = MagicMock()
    document_query.filter.return_value.with_for_update.return_value.first.return_value = (
        document
    )

    clock_query = MagicMock()
    clock_query.scalar.return_value = database_now

    db.query.side_effect = [
        document_query,
        clock_query,
    ]

    service = DocumentProcessingService(
        storage=MagicMock(),
        extraction_service=MagicMock(),
        chunking_service=MagicMock(),
        chunk_persistence_service=MagicMock(),
        embedding_service=MagicMock(),
    )

    new_token = service._claim_document(
        db=db,
        document_id=document_id,
    )

    assert document.processing_status == "processing"
    assert document.processing_started_at == database_now

    assert new_token != old_token
    assert document.processing_claim_token == new_token

    assert document.processing_error is None
    assert db.commit.call_count == 1

def test_rejects_completed_document():
    document_id = uuid4()
    existing_token = uuid4()
    database_now = datetime.now(timezone.utc)

    document = SimpleNamespace(
        id=document_id,
        processing_status="completed",
        processing_started_at=database_now,
        processing_claim_token=existing_token,
        processing_error=None,
    )

    db = MagicMock()

    document_query = MagicMock()
    document_query.filter.return_value.with_for_update.return_value.first.return_value = (
        document
    )

    db.query.return_value = document_query

    service = DocumentProcessingService(
        storage=MagicMock(),
        extraction_service=MagicMock(),
        chunking_service=MagicMock(),
        chunk_persistence_service=MagicMock(),
        embedding_service=MagicMock(),
    )

    with pytest.raises(DocumentAlreadyProcessedError):
        service._claim_document(
            db=db,
            document_id=document_id,
        )

    assert document.processing_status == "completed"
    assert document.processing_claim_token == existing_token
    db.commit.assert_not_called()