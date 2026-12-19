
from unittest.mock import Mock
from uuid import uuid4

import pytest

from app.services.rag_retrieval_service import RAGRetrievalService


@pytest.fixture
def services():
    embedding_service = Mock()
    retrieval_service = Mock()

    embedding_service.embed_texts.return_value = [
        [0.1, 0.2, 0.3]
    ]

    retrieval_service.retrieve_relevant_chunks.return_value = [
        {
            "chunk_id": uuid4(),
            "document_id": uuid4(),
            "filename": "startup.pdf",
            "content": "The company generated revenue of 10 million.",
            "chunk_index": 0,
            "page_number": 2,
            "source_location": "Page 2",
            "distance": 0.15,
        }
    ]

    service = RAGRetrievalService(
        embedding_service=embedding_service,
        retrieval_service=retrieval_service,
    )

    return service, embedding_service, retrieval_service


def test_generates_query_embedding_and_retrieves_chunks(services):
    service, embedding_service, retrieval_service = services

    db = Mock()
    startup_id = uuid4()

    results = service.retrieve_relevant_chunks(
        db=db,
        startup_id=startup_id,
        question="What is the company's revenue?",
        top_k=5,
    )

    embedding_service.embed_texts.assert_called_once_with(
        ["What is the company's revenue?"]
    )

    retrieval_service.retrieve_relevant_chunks.assert_called_once_with(
        db=db,
        startup_id=startup_id,
        query_embedding=[0.1, 0.2, 0.3],
        top_k=5,
    )

    assert len(results) == 1
    assert results[0]["filename"] == "startup.pdf"
    assert results[0]["page_number"] == 2


def test_returns_empty_list_when_no_evidence_is_found(services):
    service, embedding_service, retrieval_service = services

    retrieval_service.retrieve_relevant_chunks.return_value = []

    results = service.retrieve_relevant_chunks(
        db=Mock(),
        startup_id=uuid4(),
        question="What is the company's revenue?",
    )

    assert results == []
    embedding_service.embed_texts.assert_called_once()


def test_rejects_non_string_question(services):
    service, embedding_service, _ = services

    with pytest.raises(TypeError, match="Question must be a string"):
        service.retrieve_relevant_chunks(
            db=Mock(),
            startup_id=uuid4(),
            question=123,
        )

    embedding_service.embed_texts.assert_not_called()


@pytest.mark.parametrize("question", ["", "   ", "\n\t"])
def test_rejects_empty_question(services, question):
    service, embedding_service, _ = services

    with pytest.raises(ValueError, match="Question cannot be empty"):
        service.retrieve_relevant_chunks(
            db=Mock(),
            startup_id=uuid4(),
            question=question,
        )

    embedding_service.embed_texts.assert_not_called()


@pytest.mark.parametrize("top_k", [0, -1])
def test_rejects_non_positive_top_k(services, top_k):
    service, embedding_service, _ = services

    with pytest.raises(ValueError, match="greater than zero"):
        service.retrieve_relevant_chunks(
            db=Mock(),
            startup_id=uuid4(),
            question="What is the revenue?",
            top_k=top_k,
        )

    embedding_service.embed_texts.assert_not_called()


@pytest.mark.parametrize(
    "top_k",
    [True, False, 1.5, "5", None],
)
def test_rejects_non_integer_top_k(services, top_k):
    service, embedding_service, _ = services

    with pytest.raises(TypeError, match="top_k must be an integer"):
        service.retrieve_relevant_chunks(
            db=Mock(),
            startup_id=uuid4(),
            question="What is the revenue?",
            top_k=top_k,
        )

    embedding_service.embed_texts.assert_not_called()


def test_propagates_embedding_provider_errors(services):
    service, embedding_service, retrieval_service = services

    embedding_service.embed_texts.side_effect = RuntimeError(
        "Embedding provider unavailable"
    )

    with pytest.raises(RuntimeError, match="Embedding provider unavailable"):
        service.retrieve_relevant_chunks(
            db=Mock(),
            startup_id=uuid4(),
            question="What is the revenue?",
        )

    retrieval_service.retrieve_relevant_chunks.assert_not_called()


def test_propagates_retrieval_errors(services):
    service, embedding_service, retrieval_service = services

    retrieval_service.retrieve_relevant_chunks.side_effect = RuntimeError(
        "Database unavailable"
    )

    with pytest.raises(RuntimeError, match="Database unavailable"):
        service.retrieve_relevant_chunks(
            db=Mock(),
            startup_id=uuid4(),
            question="What is the revenue?",
        )

    embedding_service.embed_texts.assert_called_once()
