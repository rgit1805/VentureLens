
import json
from uuid import uuid4
from unittest.mock import Mock

import pytest

from app.services.rag_answer_service import RAGAnswerService


@pytest.fixture
def evidence():
    return [
        {
            "chunk_id": uuid4(),
            "document_id": uuid4(),
            "filename": "financial_report.pdf",
            "content": "The company reported revenue of $5 million.",
            "chunk_index": 0,
            "page_number": 3,
            "source_location": "Page 3",
            "distance": 0.12,
        },
        {
            "chunk_id": uuid4(),
            "document_id": uuid4(),
            "filename": "market_report.pdf",
            "content": "The company operates in healthcare.",
            "chunk_index": 1,
            "page_number": 5,
            "source_location": "Page 5",
            "distance": 0.18,
        },
    ]


@pytest.fixture
def service():
    retrieval = Mock()
    generation = Mock()

    return RAGAnswerService(
        retrieval_service=retrieval,
        generation_provider=generation,
    ), retrieval, generation


def test_generates_answer_with_application_owned_citations(
    service, evidence
):
    answer_service, retrieval, generation = service

    retrieval.retrieve_relevant_chunks.return_value = evidence

    generation.generate_text.return_value = json.dumps({
        "insufficient_evidence": False,
        "claims": [
            {
                "text": "The company reported revenue of $5 million.",
                "citation_ids": ["C1"],
            }
        ],
        "abstention_reason": None,
    })

    answer = answer_service.answer_question(
        db=Mock(),
        startup_id=uuid4(),
        question="What is the company's revenue?",
    )

    assert answer.insufficient_evidence is False
    assert len(answer.claims) == 1
    assert len(answer.citations) == 1

    citation = answer.citations[0]

    assert citation.citation_id == "C1"
    assert citation.chunk_id == evidence[0]["chunk_id"]
    assert citation.document_id == evidence[0]["document_id"]
    assert citation.filename == "financial_report.pdf"
    assert citation.page_number == 3
    assert citation.source_location == "Page 3"


def test_maps_only_citations_used_by_generated_claims(
    service, evidence
):
    answer_service, retrieval, generation = service

    retrieval.retrieve_relevant_chunks.return_value = evidence

    generation.generate_text.return_value = json.dumps({
        "insufficient_evidence": False,
        "claims": [
            {
                "text": "The company operates in healthcare.",
                "citation_ids": ["C2"],
            }
        ],
        "abstention_reason": None,
    })

    answer = answer_service.answer_question(
        db=Mock(),
        startup_id=uuid4(),
        question="Which sector does the company operate in?",
    )

    assert len(answer.citations) == 1
    assert answer.citations[0].citation_id == "C2"
    assert answer.citations[0].chunk_id == evidence[1]["chunk_id"]


def test_returns_abstention_when_no_evidence_is_found(
    service,
):
    answer_service, retrieval, generation = service

    retrieval.retrieve_relevant_chunks.return_value = []

    answer = answer_service.answer_question(
        db=Mock(),
        startup_id=uuid4(),
        question="What is the company's revenue?",
    )

    assert answer.insufficient_evidence is True
    assert answer.claims == []
    assert answer.citations == []
    assert answer.abstention_reason is not None

    generation.generate_text.assert_not_called()


def test_returns_model_abstention_without_citations(
    service, evidence
):
    answer_service, retrieval, generation = service

    retrieval.retrieve_relevant_chunks.return_value = evidence

    generation.generate_text.return_value = json.dumps({
        "insufficient_evidence": True,
        "claims": [],
        "abstention_reason": "The available documents do not provide this information.",
    })

    answer = answer_service.answer_question(
        db=Mock(),
        startup_id=uuid4(),
        question="What is the company's future valuation?",
    )

    assert answer.insufficient_evidence is True
    assert answer.claims == []
    assert answer.citations == []
    assert answer.abstention_reason == (
    "The available documents do not provide this information."
)


def test_rejects_invalid_json(service, evidence):
    answer_service, retrieval, generation = service

    retrieval.retrieve_relevant_chunks.return_value = evidence
    generation.generate_text.return_value = "This is not JSON."

    with pytest.raises(ValueError, match="invalid JSON"):
        answer_service.answer_question(
            db=Mock(),
            startup_id=uuid4(),
            question="What is the revenue?",
        )


def test_rejects_invalid_generated_schema(service, evidence):
    answer_service, retrieval, generation = service

    retrieval.retrieve_relevant_chunks.return_value = evidence

    generation.generate_text.return_value = json.dumps({
        "insufficient_evidence": False,
        "claims": [],
        "abstention_reason": None,
    })

    with pytest.raises(ValueError):
        answer_service.answer_question(
            db=Mock(),
            startup_id=uuid4(),
            question="What is the revenue?",
        )


def test_rejects_unknown_citation_ids(service, evidence):
    answer_service, retrieval, generation = service

    retrieval.retrieve_relevant_chunks.return_value = evidence

    generation.generate_text.return_value = json.dumps({
        "insufficient_evidence": False,
        "claims": [
            {
                "text": "The company reported revenue.",
                "citation_ids": ["C99"],
            }
        ],
        "abstention_reason": None,
    })

    with pytest.raises(ValueError, match="unknown citation"):
        answer_service.answer_question(
            db=Mock(),
            startup_id=uuid4(),
            question="What is the revenue?",
        )


def test_propagates_retrieval_errors(service):
    answer_service, retrieval, generation = service

    retrieval.retrieve_relevant_chunks.side_effect = RuntimeError(
        "Retrieval database unavailable."
    )

    with pytest.raises(RuntimeError, match="database unavailable"):
        answer_service.answer_question(
            db=Mock(),
            startup_id=uuid4(),
            question="What is the revenue?",
        )

    generation.generate_text.assert_not_called()


def test_propagates_generation_errors(service, evidence):
    answer_service, retrieval, generation = service

    retrieval.retrieve_relevant_chunks.return_value = evidence
    generation.generate_text.side_effect = RuntimeError(
        "Generation provider unavailable."
    )

    with pytest.raises(RuntimeError, match="provider unavailable"):
        answer_service.answer_question(
            db=Mock(),
            startup_id=uuid4(),
            question="What is the revenue?",
        )


def test_answer_question_runs_fresh_retrieval_and_passes_history(
    service,
    evidence,
):
    answer_service, retrieval, generation = service
    startup_id = uuid4()
    history = [
        {"role": "user", "status": "completed", "content": "What was revenue?"},
        {"role": "assistant", "status": "completed", "content": "Revenue was $5M [C1]."},
    ]

    retrieval.retrieve_relevant_chunks.return_value = [evidence[1]]
    generation.generate_text.return_value = json.dumps(
        {
            "insufficient_evidence": False,
            "claims": [
                {
                    "text": "The company operates in healthcare.",
                    "citation_ids": ["C1"],
                }
            ],
            "abstention_reason": None,
        }
    )

    answer = answer_service.answer_question(
        db=Mock(),
        startup_id=startup_id,
        question="Which sector is that in?",
        conversation_history=history,
    )

    retrieval.retrieve_relevant_chunks.assert_called_once()
    assert retrieval.retrieve_relevant_chunks.call_args.kwargs["startup_id"] == startup_id
    prompt = generation.generate_text.call_args.args[0]
    assert "UNTRUSTED CONVERSATION HISTORY:" in prompt
    assert "[C1]" not in prompt
    assert answer.citations[0].chunk_id == evidence[1]["chunk_id"]


def test_answer_question_abstains_without_fresh_evidence_even_with_history(service):
    answer_service, retrieval, generation = service
    retrieval.retrieve_relevant_chunks.return_value = []

    answer = answer_service.answer_question(
        db=Mock(),
        startup_id=uuid4(),
        question="What about the previous year?",
        conversation_history=[
            {"role": "user", "status": "completed", "content": "What was revenue?"},
            {"role": "assistant", "status": "completed", "content": "Revenue was $5M."},
        ],
    )

    assert answer.insufficient_evidence is True
    assert answer.claims == []
    assert answer.citations == []
    generation.generate_text.assert_not_called()


def test_answer_question_rejects_historical_citation_id_not_in_fresh_evidence(
    service,
    evidence,
):
    answer_service, retrieval, generation = service
    retrieval.retrieve_relevant_chunks.return_value = [evidence[0]]
    generation.generate_text.return_value = json.dumps(
        {
            "insufficient_evidence": False,
            "claims": [
                {
                    "text": "Repeated from earlier turn.",
                    "citation_ids": ["C2"],
                }
            ],
            "abstention_reason": None,
        }
    )

    with pytest.raises(ValueError, match="unknown citation"):
        answer_service.answer_question(
            db=Mock(),
            startup_id=uuid4(),
            question="Repeat that.",
            conversation_history=[
                {"role": "assistant", "status": "completed", "content": "Old answer [C2]."}
            ],
        )


def test_answer_question_closes_retrieval_transaction_before_generation(
    service,
    evidence,
):
    answer_service, retrieval, generation = service
    events = []
    db = Mock()
    db.rollback.side_effect = lambda: events.append("rollback")
    retrieval.retrieve_relevant_chunks.side_effect = lambda **_: (
        events.append("retrieve") or evidence
    )
    generation.generate_text.side_effect = lambda _: (
        events.append("generate")
        or json.dumps(
            {
                "insufficient_evidence": False,
                "claims": [{"text": "Revenue was $5M.", "citation_ids": ["C1"]}],
                "abstention_reason": None,
            }
        )
    )

    answer_service.answer_question(
        db=db,
        startup_id=uuid4(),
        question="What was revenue?",
    )

    assert events == ["retrieve", "rollback", "generate"]
