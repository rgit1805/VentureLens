
from types import SimpleNamespace
from unittest.mock import Mock
from uuid import uuid4

import pytest

from app.db.models.document import Document
from app.db.models.document_chunk import DocumentChunk
from app.services.document_embedding_service import DocumentEmbeddingService
from app.services.document_processing_lease import DocumentLeaseOwnershipError

def make_chunks():
    return [
        SimpleNamespace(
            chunk_index=0,
            content="Company overview",
            embedding=None,
        ),
        SimpleNamespace(
            chunk_index=1,
            content="Financial performance",
            embedding=None,
        ),
    ]


def make_db(chunks, claim_token):
    chunk_query = Mock()
    chunk_query.filter.return_value = chunk_query
    chunk_query.order_by.return_value = chunk_query
    chunk_query.all.return_value = chunks

    document = SimpleNamespace(
        processing_status="processing",
        processing_claim_token=claim_token,
    )

    document_query = Mock()
    document_query.filter.return_value = document_query
    document_query.with_for_update.return_value = document_query
    document_query.first.return_value = document

    db = Mock()

    def query_side_effect(model):
        if model == DocumentChunk:
            return chunk_query
        if model == Document:
            return document_query
        raise AssertionError(f"Unexpected model: {model}")

    db.query.side_effect = query_side_effect

    return db, chunk_query


def test_persists_embeddings_for_document_chunks_atomically():
    chunks = make_chunks()
    claim_token = uuid4()
    db, query = make_db(chunks, claim_token)

    embedding_service = Mock()
    embedding_service.embed_texts.return_value = [
        [0.1, 0.2],
        [0.3, 0.4],
    ]

    service = DocumentEmbeddingService(embedding_service)

    count = service.embed_document_chunks(
        db,
        uuid4(),
        claim_token,
    )

    assert count == 2
    assert chunks[0].embedding == [0.1, 0.2]
    assert chunks[1].embedding == [0.3, 0.4]

    embedding_service.embed_texts.assert_called_once_with(
        ["Company overview", "Financial performance"]
    )

    db.commit.assert_called_once()
    db.rollback.assert_not_called()
    query.all.assert_called_once()


def test_returns_zero_when_no_unembedded_chunks_exist():
    claim_token = uuid4()
    db, _ = make_db([], claim_token)

    embedding_service = Mock()
    service = DocumentEmbeddingService(embedding_service)

    count = service.embed_document_chunks(
        db,
        uuid4(),
        claim_token,
    )

    assert count == 0
    embedding_service.embed_texts.assert_not_called()
    db.commit.assert_not_called()
    db.rollback.assert_not_called()


def test_rolls_back_when_embedding_generation_fails():
    chunks = make_chunks()
    claim_token = uuid4()
    db, _ = make_db(chunks, claim_token)

    embedding_service = Mock()
    embedding_service.embed_texts.side_effect = RuntimeError(
        "provider unavailable"
    )

    service = DocumentEmbeddingService(embedding_service)

    with pytest.raises(RuntimeError, match="provider unavailable"):
        service.embed_document_chunks(
            db,
            uuid4(),
            claim_token,
        )

    assert all(chunk.embedding is None for chunk in chunks)
    db.commit.assert_not_called()
    db.rollback.assert_called_once()


def test_rolls_back_when_database_commit_fails():
    chunks = make_chunks()
    claim_token = uuid4()
    db, _ = make_db(chunks, claim_token)

    embedding_service = Mock()
    embedding_service.embed_texts.return_value = [
        [0.1, 0.2],
        [0.3, 0.4],
    ]

    db.commit.side_effect = RuntimeError("database unavailable")

    service = DocumentEmbeddingService(embedding_service)

    with pytest.raises(RuntimeError, match="database unavailable"):
        service.embed_document_chunks(
            db,
            uuid4(),
            claim_token,
        )

    db.commit.assert_called_once()
    db.rollback.assert_called_once()


def test_rejects_stale_worker_before_persisting_embeddings():
    chunks = make_chunks()

    stale_token = uuid4()
    current_token = uuid4()

    db, _ = make_db(chunks, current_token)

    embedding_service = Mock()
    embedding_service.embed_texts.return_value = [
        [0.1, 0.2],
        [0.3, 0.4],
    ]

    service = DocumentEmbeddingService(embedding_service)

    with pytest.raises(DocumentLeaseOwnershipError):
        service.embed_document_chunks(
            db,
            uuid4(),
            stale_token,
        )

    assert all(chunk.embedding is None for chunk in chunks)
    db.commit.assert_not_called()
    db.rollback.assert_called_once()
