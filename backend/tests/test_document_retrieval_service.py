
import math
from uuid import uuid4

import pytest

from app.core.config import settings
from app.db.models.document import Document
from app.db.models.document_chunk import DocumentChunk
from app.db.models.startup import Startup
from app.db.models.user import User
from app.services.document_retrieval_service import DocumentRetrievalService


@pytest.fixture
def retrieval_service():
    return DocumentRetrievalService()


@pytest.fixture
def retrieval_data(db_session):
    """Create two startups with documents and chunks for retrieval tests."""

    user = User(
        email=f"retrieval-{uuid4()}@example.com",
        password_hash="test-password-hash",
        full_name="Retrieval Test User",
    )
    db_session.add(user)
    db_session.flush()

    startup_a = Startup(
        owner_id=user.id,
        name="Startup A",
        description="First test startup",
        industry="Technology",
        stage="Seed",
    )
    startup_b = Startup(
        owner_id=user.id,
        name="Startup B",
        description="Second test startup",
        industry="Healthcare",
        stage="Series A",
    )
    db_session.add_all([startup_a, startup_b])
    db_session.flush()

    document_a = Document(
        startup_id=startup_a.id,
        filename="startup_a.pdf",
        file_type="application/pdf",
        storage_path="test/startup_a.pdf",
        processing_status="completed",
    )
    document_b = Document(
        startup_id=startup_b.id,
        filename="startup_b.pdf",
        file_type="application/pdf",
        storage_path="test/startup_b.pdf",
        processing_status="completed",
    )
    incomplete_document = Document(
        startup_id=startup_a.id,
        filename="incomplete.pdf",
        file_type="application/pdf",
        storage_path="test/incomplete.pdf",
        processing_status="processing",
    )

    db_session.add_all([document_a, document_b, incomplete_document])
    db_session.flush()

    return {
        "startup_a": startup_a,
        "startup_b": startup_b,
        "document_a": document_a,
        "document_b": document_b,
        "incomplete_document": incomplete_document,
    }


def make_vector(index):
    """Create a 768-dimensional vector with one non-zero value."""
    vector = [0.0] * settings.embedding_dimension
    vector[index] = 1.0
    return vector


def add_chunk(
    db_session,
    document,
    chunk_index,
    content,
    embedding,
    page_number=1,
    source_location=None,
):
    chunk = DocumentChunk(
        document_id=document.id,
        chunk_index=chunk_index,
        content=content,
        embedding=embedding,
        page_number=page_number,
        source_location=source_location,
    )
    db_session.add(chunk)
    db_session.flush()
    return chunk


def test_retrieves_chunks_in_cosine_distance_order(
    db_session,
    retrieval_service,
    retrieval_data,
):
    document = retrieval_data["document_a"]
    startup = retrieval_data["startup_a"]

    exact_match = add_chunk(
        db_session, document, 0, "Exact match", make_vector(0)
    )
    orthogonal = add_chunk(
        db_session, document, 1, "Orthogonal match", make_vector(1)
    )
    opposite = add_chunk(
        db_session, document, 2, "Opposite match", make_vector(0)
    )

    # Replace the third vector with the opposite direction.
    opposite.embedding = [-1.0] + [0.0] * (
        settings.embedding_dimension - 1
    )
    db_session.flush()

    results = retrieval_service.retrieve_relevant_chunks(
        db_session,
        startup.id,
        make_vector(0),
        top_k=3,
    )

    assert [result["chunk_id"] for result in results] == [
        exact_match.id,
        orthogonal.id,
        opposite.id,
    ]
    assert results[0]["distance"] == pytest.approx(0.0)
    assert results[1]["distance"] == pytest.approx(1.0)
    assert results[2]["distance"] == pytest.approx(2.0)


def test_limits_results_using_top_k(
    db_session,
    retrieval_service,
    retrieval_data,
):
    document = retrieval_data["document_a"]
    startup = retrieval_data["startup_a"]

    for index in range(4):
        add_chunk(
            db_session,
            document,
            index,
            f"Chunk {index}",
            make_vector(index),
        )

    results = retrieval_service.retrieve_relevant_chunks(
        db_session,
        startup.id,
        make_vector(0),
        top_k=2,
    )

    assert len(results) == 2


def test_retrieval_is_isolated_by_startup(
    db_session,
    retrieval_service,
    retrieval_data,
):
    document_a = retrieval_data["document_a"]
    document_b = retrieval_data["document_b"]

    chunk_a = add_chunk(
        db_session, document_a, 0, "Startup A content", make_vector(0)
    )
    add_chunk(
        db_session, document_b, 0, "Startup B content", make_vector(0)
    )

    results = retrieval_service.retrieve_relevant_chunks(
        db_session,
        retrieval_data["startup_a"].id,
        make_vector(0),
    )

    assert len(results) == 1
    assert results[0]["chunk_id"] == chunk_a.id
    assert results[0]["filename"] == "startup_a.pdf"


def test_excludes_incomplete_documents(
    db_session,
    retrieval_service,
    retrieval_data,
):
    document = retrieval_data["incomplete_document"]

    add_chunk(
        db_session,
        document,
        0,
        "Content from an incomplete document",
        make_vector(0),
    )

    results = retrieval_service.retrieve_relevant_chunks(
        db_session,
        retrieval_data["startup_a"].id,
        make_vector(0),
    )

    assert results == []


def test_excludes_chunks_without_embeddings(
    db_session,
    retrieval_service,
    retrieval_data,
):
    add_chunk(
        db_session,
        retrieval_data["document_a"],
        0,
        "Chunk without embedding",
        None,
    )

    results = retrieval_service.retrieve_relevant_chunks(
        db_session,
        retrieval_data["startup_a"].id,
        make_vector(0),
    )

    assert results == []


def test_returns_document_and_source_metadata(
    db_session,
    retrieval_service,
    retrieval_data,
):
    chunk = add_chunk(
        db_session,
        retrieval_data["document_a"],
        0,
        "Revenue increased by 20 percent.",
        make_vector(0),
        page_number=7,
        source_location="Page 7, paragraph 2",
    )

    results = retrieval_service.retrieve_relevant_chunks(
        db_session,
        retrieval_data["startup_a"].id,
        make_vector(0),
    )

    assert len(results) == 1

    result = results[0]
    assert result["chunk_id"] == chunk.id
    assert result["document_id"] == retrieval_data["document_a"].id
    assert result["filename"] == "startup_a.pdf"
    assert result["content"] == "Revenue increased by 20 percent."
    assert result["chunk_index"] == 0
    assert result["page_number"] == 7
    assert result["source_location"] == "Page 7, paragraph 2"
    assert result["distance"] == pytest.approx(0.0)


@pytest.mark.parametrize(
    "query_embedding",
    [
        None,
        "not-a-list",
        (0.0,) * 768,
    ],
)
def test_rejects_non_list_query_embeddings(
    retrieval_service,
    query_embedding,
):
    with pytest.raises(TypeError, match="Query embedding must be a list"):
        retrieval_service.retrieve_relevant_chunks(
            db=None,
            startup_id=uuid4(),
            query_embedding=query_embedding,
        )


def test_rejects_wrong_embedding_dimensions(retrieval_service):
    with pytest.raises(ValueError, match="dimensions"):
        retrieval_service.retrieve_relevant_chunks(
            db=None,
            startup_id=uuid4(),
            query_embedding=[0.0] * (settings.embedding_dimension - 1),
        )


@pytest.mark.parametrize(
    "invalid_value",
    [
        True,
        False,
        "1.0",
        None,
    ],
)
def test_rejects_non_numeric_embedding_values(
    retrieval_service,
    invalid_value,
):
    embedding = make_vector(0)
    embedding[1] = invalid_value

    with pytest.raises(ValueError, match="numeric values"):
        retrieval_service.retrieve_relevant_chunks(
            db=None,
            startup_id=uuid4(),
            query_embedding=embedding,
        )


@pytest.mark.parametrize(
    "invalid_value",
    [
        math.nan,
        math.inf,
        -math.inf,
    ],
)
def test_rejects_non_finite_embedding_values(
    retrieval_service,
    invalid_value,
):
    embedding = make_vector(0)
    embedding[1] = invalid_value

    with pytest.raises(ValueError, match="finite"):
        retrieval_service.retrieve_relevant_chunks(
            db=None,
            startup_id=uuid4(),
            query_embedding=embedding,
        )


@pytest.mark.parametrize("top_k", [0, -1])
def test_rejects_non_positive_top_k(retrieval_service, top_k):
    with pytest.raises(ValueError, match="greater than zero"):
        retrieval_service.retrieve_relevant_chunks(
            db=None,
            startup_id=uuid4(),
            query_embedding=make_vector(0),
            top_k=top_k,
        )


@pytest.mark.parametrize(
    "top_k",
    [
        True,
        False,
        1.5,
        "5",
        None,
    ],
)
def test_rejects_non_integer_top_k(retrieval_service, top_k):
    with pytest.raises(TypeError, match="top_k must be an integer"):
        retrieval_service.retrieve_relevant_chunks(
            db=None,
            startup_id=uuid4(),
            query_embedding=make_vector(0),
            top_k=top_k,
        )
