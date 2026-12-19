
from uuid import uuid4

import pytest
from pydantic import ValidationError

from app.ai.generation.schemas import (
    AnswerClaim,
    AnswerCitation,
    RAGAnswer,
)


@pytest.fixture
def citation():
    return AnswerCitation(
        citation_id="C1",
        chunk_id=uuid4(),
        document_id=uuid4(),
        filename="financial_report.pdf",
        page_number=7,
        source_location="Page 7, paragraph 2",
    )


def test_valid_citation(citation):
    assert citation.citation_id == "C1"
    assert citation.filename == "financial_report.pdf"


def test_valid_claim():
    claim = AnswerClaim(
        text="Revenue increased by 20%.",
        citation_ids=["C1"],
    )

    assert claim.text == "Revenue increased by 20%."


def test_claim_text_is_trimmed():
    claim = AnswerClaim(
        text="  Revenue increased.  ",
        citation_ids=["C1"],
    )

    assert claim.text == "Revenue increased."


def test_rejects_empty_claim():
    with pytest.raises(ValidationError):
        AnswerClaim(text="   ", citation_ids=["C1"])


def test_rejects_claim_without_citations():
    with pytest.raises(ValidationError):
        AnswerClaim(text="Revenue increased.", citation_ids=[])


def test_rejects_duplicate_claim_citations():
    with pytest.raises(ValidationError, match="Duplicate citation"):
        AnswerClaim(
            text="Revenue increased.",
            citation_ids=["C1", "C1"],
        )


def test_valid_rag_answer(citation):
    answer = RAGAnswer(
        insufficient_evidence=False,
        claims=[
            AnswerClaim(
                text="Revenue increased by 20%.",
                citation_ids=["C1"],
            )
        ],
        citations=[citation],
    )

    assert len(answer.claims) == 1
    assert len(answer.citations) == 1


def test_rejects_unknown_citation_reference():
    with pytest.raises(ValidationError, match="unknown citations"):
        RAGAnswer(
            insufficient_evidence=False,
            claims=[
                AnswerClaim(
                    text="Revenue increased.",
                    citation_ids=["C2"],
                )
            ],
            citations=[
                AnswerCitation(
                    citation_id="C1",
                    chunk_id=uuid4(),
                    document_id=uuid4(),
                    filename="report.pdf",
                )
            ],
        )


def test_rejects_duplicate_citation_ids(citation):
    duplicate = citation.model_copy()

    with pytest.raises(ValidationError, match="Duplicate citation"):
        RAGAnswer(
            insufficient_evidence=False,
            claims=[
                AnswerClaim(
                    text="Revenue increased.",
                    citation_ids=["C1"],
                )
            ],
            citations=[citation, duplicate],
        )


def test_valid_insufficient_evidence_response():
    answer = RAGAnswer(
        insufficient_evidence=True,
        abstention_reason="No relevant financial evidence was found.",
    )

    assert answer.insufficient_evidence is True
    assert answer.claims == []
    assert answer.citations == []


def test_rejects_claims_in_abstention_response(citation):
    with pytest.raises(ValidationError, match="cannot contain claims"):
        RAGAnswer(
            insufficient_evidence=True,
            claims=[
                AnswerClaim(
                    text="Revenue increased.",
                    citation_ids=["C1"],
                )
            ],
            citations=[citation],
        )


def test_rejects_supported_answer_without_evidence():
    with pytest.raises(ValidationError, match="must contain claims and citations"):
        RAGAnswer(insufficient_evidence=False)


def test_rejects_invalid_page_number():
    with pytest.raises(ValidationError):
        AnswerCitation(
            citation_id="C1",
            chunk_id=uuid4(),
            document_id=uuid4(),
            filename="report.pdf",
            page_number=0,
        )


def test_rejects_unexpected_fields():
    with pytest.raises(ValidationError):
        AnswerCitation(
            citation_id="C1",
            chunk_id=uuid4(),
            document_id=uuid4(),
            filename="report.pdf",
            invented_field="not allowed",
        )
