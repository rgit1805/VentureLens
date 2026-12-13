
from uuid import uuid4
from unittest.mock import Mock

import pytest
from fastapi.testclient import TestClient

from app.api.v1 import questions as questions_api


from app.db.session import get_db
from app.main import app
from app.ai.generation.schemas import RAGAnswer, AnswerClaim, AnswerCitation


@pytest.fixture
def client(db_session):
    def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db

    with TestClient(app) as test_client:
        yield test_client

    app.dependency_overrides.pop(get_db, None)


def register_user(client, email):
    response = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": "StrongPassword@123",
            "full_name": "Test Analyst",
        },
    )
    assert response.status_code == 201

    login_response = client.post(
        "/api/v1/auth/login",
        json={
            "email": email,
            "password": "StrongPassword@123",
        },
    )
    assert login_response.status_code == 200

    token = login_response.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def create_startup(client, headers, name="DemoTech"):
    response = client.post(
        "/api/v1/startups",
        headers=headers,
        json={"name": name},
    )
    assert response.status_code == 201
    return response.json()


def question_url(startup_id):
    return f"/api/v1/startups/{startup_id}/questions"


@pytest.fixture
def supported_answer():
    return RAGAnswer(
        insufficient_evidence=False,
        claims=[
            AnswerClaim(
                text="The company reported revenue of INR 60 lakh.",
                citation_ids=["C1"],
            )
        ],
        citations=[
            AnswerCitation(
                citation_id="C1",
                chunk_id=uuid4(),
                document_id=uuid4(),
                filename="financial_report.txt",
                page_number=None,
                source_location="Chunk 0",
            )
        ],
        abstention_reason=None,
    )


@pytest.fixture
def abstention_answer():
    return RAGAnswer(
        insufficient_evidence=True,
        claims=[],
        citations=[],
        abstention_reason=(
            "The available documents do not contain valuation information."
        ),
    )


def test_ask_question_returns_evidence_backed_answer(
    client,
    monkeypatch,
    supported_answer,
):
    headers = register_user(client, "question-owner@example.com")
    startup = create_startup(client, headers)

    answer_service = Mock()
    answer_service.answer_question.return_value = supported_answer

    factory = Mock(return_value=answer_service)

    monkeypatch.setattr(
        questions_api,
        "get_rag_answer_service",
        factory,
    )

    response = client.post(
        question_url(startup["id"]),
        headers=headers,
        json={"question": "What was the revenue?"},
    )

    assert response.status_code == 200

    data = response.json()

    assert data["insufficient_evidence"] is False
    assert len(data["claims"]) == 1
    assert data["claims"][0]["text"] == (
        "The company reported revenue of INR 60 lakh."
    )
    assert len(data["citations"]) == 1
    assert data["citations"][0]["citation_id"] == "C1"

    factory.assert_called_once()

    answer_service.answer_question.assert_called_once()

    call_kwargs = answer_service.answer_question.call_args.kwargs

    assert str(call_kwargs["startup_id"]) == startup["id"]
    assert call_kwargs["question"] == "What was the revenue?"
    assert call_kwargs["top_k"] == 5


def test_ask_question_returns_abstention_when_evidence_is_missing(
    client,
    monkeypatch,
    abstention_answer,
):
    headers = register_user(client, "abstention-owner@example.com")
    startup = create_startup(client, headers)

    answer_service = Mock()
    answer_service.answer_question.return_value = abstention_answer

    monkeypatch.setattr(
        questions_api,
        "get_rag_answer_service",
        lambda: answer_service,
    )

    response = client.post(
        question_url(startup["id"]),
        headers=headers,
        json={"question": "What is the company valuation?"},
    )

    assert response.status_code == 200

    data = response.json()

    assert data["insufficient_evidence"] is True
    assert data["claims"] == []
    assert data["citations"] == []
    assert data["abstention_reason"] is not None


def test_asking_question_requires_authentication(client):
    response = client.post(
        question_url(uuid4()),
        json={"question": "What was the revenue?"},
    )

    assert response.status_code == 401


def test_other_user_cannot_ask_questions_about_startup(
    client,
    monkeypatch,
):
    owner_headers = register_user(client, "question-owner2@example.com")
    other_headers = register_user(client, "question-other@example.com")

    startup = create_startup(client, owner_headers)

    factory = Mock()

    monkeypatch.setattr(
        questions_api,
        "get_rag_answer_service",
        factory,
    )

    response = client.post(
        question_url(startup["id"]),
        headers=other_headers,
        json={"question": "What was the revenue?"},
    )

    assert response.status_code == 404

    # Unauthorized users must never trigger AI provider construction.
    factory.assert_not_called()


@pytest.mark.parametrize(
    "payload",
    [
        {"question": ""},
        {"question": "     "},
        {"question": "A" * 2001},
        {
            "question": "What was the revenue?",
            "unexpected_field": "not allowed",
        },
    ],
)
def test_question_endpoint_rejects_invalid_request(
    client,
    monkeypatch,
    payload,
):
    headers = register_user(client, "invalid-question@example.com")
    startup = create_startup(client, headers)

    factory = Mock()

    monkeypatch.setattr(
        questions_api,
        "get_rag_answer_service",
        factory,
    )

    response = client.post(
        question_url(startup["id"]),
        headers=headers,
        json=payload,
    )

    assert response.status_code == 422
    factory.assert_not_called()


def test_question_endpoint_does_not_expose_internal_errors(
    client,
    monkeypatch,
):
    headers = register_user(client, "provider-error@example.com")
    startup = create_startup(client, headers)

    answer_service = Mock()
    answer_service.answer_question.side_effect = RuntimeError(
        "Private Gemini API failure details."
    )

    monkeypatch.setattr(
        questions_api,
        "get_rag_answer_service",
        lambda: answer_service,
    )

    response = client.post(
        question_url(startup["id"]),
        headers=headers,
        json={"question": "What was the revenue?"},
    )

    assert response.status_code == 503
    assert response.json()["detail"] == (
        "Question answering is temporarily unavailable."
    )
    assert "Private Gemini API failure details." not in response.text
