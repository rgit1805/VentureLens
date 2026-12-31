from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from hashlib import sha256
from threading import Barrier, Event, Lock
from unittest.mock import Mock
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete, func
from sqlalchemy.orm import sessionmaker

from app.ai.generation.schemas import AnswerCitation, AnswerClaim, RAGAnswer
from app.api.v1 import conversations as conversations_api
from app.core.config import settings
from app.core.security import create_access_token
from app.db.models.conversation import Conversation
from app.db.models.document import Document
from app.db.models.message import Message
from app.db.models.startup import Startup
from app.db.models.user import User
from app.db.session import get_db
from app.main import app


@pytest.fixture
def client(db_session):
    def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db

    with TestClient(app) as test_client:
        yield test_client

    app.dependency_overrides.pop(get_db, None)


def register_user(client, email):
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": "StrongPassword@123",
            "full_name": "Test Analyst",
        },
    )
    assert reg.status_code == 201

    login = client.post(
        "/api/v1/auth/login",
        json={
            "email": email,
            "password": "StrongPassword@123",
        },
    )
    assert login.status_code == 200
    return {"Authorization": f"Bearer {login.json()['access_token']}"}


def create_startup(client, headers, name="DemoTech"):
    resp = client.post(
        "/api/v1/startups",
        headers=headers,
        json={"name": name},
    )
    assert resp.status_code == 201
    return resp.json()


def conversations_url(startup_id):
    return f"/api/v1/startups/{startup_id}/conversations"


def test_create_conversation_default_and_custom_title(client):
    headers = register_user(client, "conv-create@example.com")
    startup = create_startup(client, headers)

    default_resp = client.post(
        conversations_url(startup["id"]),
        headers=headers,
    )
    assert default_resp.status_code == 201
    default_data = default_resp.json()
    assert default_data["title"] == "New conversation"
    assert default_data["startup_id"] == startup["id"]
    assert default_data["message_count"] == 0

    custom_resp = client.post(
        conversations_url(startup["id"]),
        headers=headers,
        json={"title": "  Q4   Revenue  Review  "},
    )
    assert custom_resp.status_code == 201
    assert custom_resp.json()["title"] == "Q4 Revenue Review"


def test_conversation_endpoints_require_authentication(client):
    sid = uuid4()
    cid = uuid4()
    assert client.post(conversations_url(sid)).status_code == 401
    assert client.get(conversations_url(sid)).status_code == 401
    assert client.get(f"{conversations_url(sid)}/{cid}").status_code == 401
    assert (
        client.patch(f"{conversations_url(sid)}/{cid}", json={"title": "X"})
        .status_code
        == 401
    )
    assert client.delete(f"{conversations_url(sid)}/{cid}").status_code == 401


def test_other_user_cannot_access_or_modify_conversation(client):
    owner_headers = register_user(client, "conv-owner@example.com")
    other_headers = register_user(client, "conv-other@example.com")
    startup = create_startup(client, owner_headers)

    created = client.post(
        conversations_url(startup["id"]),
        headers=owner_headers,
        json={"title": "Private thread"},
    )
    assert created.status_code == 201
    cid = created.json()["id"]

    assert (
        client.post(conversations_url(startup["id"]), headers=other_headers).status_code
        == 404
    )
    assert (
        client.get(conversations_url(startup["id"]), headers=other_headers).status_code
        == 404
    )
    assert (
        client.get(f"{conversations_url(startup['id'])}/{cid}", headers=other_headers)
        .status_code
        == 404
    )
    assert (
        client.patch(
            f"{conversations_url(startup['id'])}/{cid}",
            headers=other_headers,
            json={"title": "Hacked"},
        ).status_code
        == 404
    )
    assert (
        client.delete(
            f"{conversations_url(startup['id'])}/{cid}",
            headers=other_headers,
        ).status_code
        == 404
    )


def test_conversation_isolated_across_startups(client):
    headers = register_user(client, "conv-iso@example.com")
    startup_one = create_startup(client, headers, "Startup One")
    startup_two = create_startup(client, headers, "Startup Two")

    created = client.post(
        conversations_url(startup_one["id"]),
        headers=headers,
        json={"title": "One only"},
    )
    cid = created.json()["id"]

    assert (
        client.get(f"{conversations_url(startup_two['id'])}/{cid}", headers=headers)
        .status_code
        == 404
    )
    assert (
        client.patch(
            f"{conversations_url(startup_two['id'])}/{cid}",
            headers=headers,
            json={"title": "Moved"},
        ).status_code
        == 404
    )
    assert (
        client.delete(
            f"{conversations_url(startup_two['id'])}/{cid}",
            headers=headers,
        ).status_code
        == 404
    )


def test_list_conversations_paginated_ordered_with_message_counts(
    client,
    db_session,
):
    headers = register_user(client, "conv-list@example.com")
    startup = create_startup(client, headers)

    c1 = client.post(
        conversations_url(startup["id"]),
        headers=headers,
        json={"title": "Older"},
    ).json()
    c2 = client.post(
        conversations_url(startup["id"]),
        headers=headers,
        json={"title": "Middle"},
    ).json()
    c3 = client.post(
        conversations_url(startup["id"]),
        headers=headers,
        json={"title": "Newest"},
    ).json()

    db_session.add(
        Message(
            conversation_id=c1["id"],
            sequence_number=1,
            role="user",
            status="completed",
            content="Hello",
            client_request_id=uuid4(),
            request_hash=sha256(b"Hello").hexdigest(),
        )
    )
    db_session.commit()

    page1 = client.get(
        f"{conversations_url(startup['id'])}?limit=2&offset=0",
        headers=headers,
    )
    assert page1.status_code == 200
    data1 = page1.json()
    assert data1["total"] == 3
    assert data1["limit"] == 2
    assert data1["offset"] == 0
    assert [item["id"] for item in data1["items"]] == [c3["id"], c2["id"]]

    page2 = client.get(
        f"{conversations_url(startup['id'])}?limit=2&offset=2",
        headers=headers,
    )
    assert page2.status_code == 200
    data2 = page2.json()
    assert [item["id"] for item in data2["items"]] == [c1["id"]]
    assert data2["items"][0]["message_count"] == 1


def test_get_conversation_detail_pagination_ordering_and_source_availability(
    client,
    db_session,
):
    headers = register_user(client, "conv-detail@example.com")
    startup = create_startup(client, headers)
    conv = client.post(
        conversations_url(startup["id"]),
        headers=headers,
        json={"title": "Diligence"},
    ).json()

    existing_doc = Document(
        startup_id=startup["id"],
        filename="live.pdf",
        file_type="pdf",
        storage_path="live.pdf",
        processing_status="completed",
    )
    db_session.add(existing_doc)
    db_session.flush()

    deleted_doc_id = uuid4()

    db_session.add_all(
        [
            Message(
                conversation_id=conv["id"],
                sequence_number=1,
                role="user",
                status="completed",
                content="Q1",
                client_request_id=uuid4(),
                request_hash=sha256(b"Q1").hexdigest(),
            ),
            Message(
                conversation_id=conv["id"],
                sequence_number=2,
                role="assistant",
                status="completed",
                content="A1",
                answer_payload={
                    "insufficient_evidence": False,
                    "claims": [{"text": "Claim 1", "citation_ids": ["C1", "C2"]}],
                    "citations": [
                        {
                            "citation_id": "C1",
                            "chunk_id": str(uuid4()),
                            "document_id": str(existing_doc.id),
                            "filename": "live.pdf",
                            "page_number": 1,
                            "source_location": "page:1",
                        },
                        {
                            "citation_id": "C2",
                            "chunk_id": str(uuid4()),
                            "document_id": str(deleted_doc_id),
                            "filename": "deleted.pdf",
                            "page_number": 2,
                            "source_location": "page:2",
                        },
                    ],
                    "abstention_reason": None,
                },
            ),
            Message(
                conversation_id=conv["id"],
                sequence_number=3,
                role="user",
                status="failed",
                content="Q2",
                error_message="Provider unavailable.",
                client_request_id=uuid4(),
                request_hash=sha256(b"Q2").hexdigest(),
            ),
        ]
    )
    db_session.commit()

    asc_resp = client.get(
        f"{conversations_url(startup['id'])}/{conv['id']}?limit=2&offset=0&order=asc",
        headers=headers,
    )
    assert asc_resp.status_code == 200
    asc_data = asc_resp.json()
    assert asc_data["total_messages"] == 3
    assert asc_data["conversation"]["message_count"] == 3
    assert [m["sequence_number"] for m in asc_data["messages"]] == [1, 2]

    citations = asc_data["messages"][1]["answer_payload"]["citations"]
    assert citations[0]["source_available"] is True
    assert citations[1]["source_available"] is False

    desc_resp = client.get(
        f"{conversations_url(startup['id'])}/{conv['id']}?limit=2&offset=0&order=desc",
        headers=headers,
    )
    assert desc_resp.status_code == 200
    assert [m["sequence_number"] for m in desc_resp.json()["messages"]] == [3, 2]


def test_rename_conversation(client):
    headers = register_user(client, "conv-rename@example.com")
    startup = create_startup(client, headers)
    conv = client.post(
        conversations_url(startup["id"]),
        headers=headers,
    ).json()

    resp = client.patch(
        f"{conversations_url(startup['id'])}/{conv['id']}",
        headers=headers,
        json={"title": "  Unit   Economics  "},
    )
    assert resp.status_code == 200
    assert resp.json()["title"] == "Unit Economics"

    bad = client.patch(
        f"{conversations_url(startup['id'])}/{conv['id']}",
        headers=headers,
        json={"title": "   "},
    )
    assert bad.status_code == 422


def test_delete_conversation_and_startup_unblocking(client, db_session):
    headers = register_user(client, "conv-delete@example.com")
    startup = create_startup(client, headers)
    conv = client.post(
        conversations_url(startup["id"]),
        headers=headers,
    ).json()

    db_session.add(
        Message(
            conversation_id=conv["id"],
            sequence_number=1,
            role="user",
            status="completed",
            content="Hello",
            client_request_id=uuid4(),
            request_hash=sha256(b"Hello").hexdigest(),
        )
    )
    db_session.commit()

    # Startup deletion is blocked while conversation exists.
    assert (
        client.delete(f"/api/v1/startups/{startup['id']}", headers=headers).status_code
        == 409
    )

    deleted = client.delete(
        f"{conversations_url(startup['id'])}/{conv['id']}",
        headers=headers,
    )
    assert deleted.status_code == 204
    assert (
        db_session.query(Message)
        .filter(Message.conversation_id == conv["id"])
        .count()
        == 0
    )

    # Repeating delete returns 404.
    assert (
        client.delete(
            f"{conversations_url(startup['id'])}/{conv['id']}",
            headers=headers,
        ).status_code
        == 404
    )

    # Startup deletion now succeeds.
    assert (
        client.delete(f"/api/v1/startups/{startup['id']}", headers=headers).status_code
        == 204
    )


def test_delete_conversation_active_turn_returns_409_and_expired_turn_succeeds(
    client,
    db_session,
):
    headers = register_user(client, "conv-lease-del@example.com")
    startup = create_startup(client, headers)
    conv = client.post(
        conversations_url(startup["id"]),
        headers=headers,
    ).json()

    db_conv = db_session.get(Conversation, conv["id"])
    db_clock = db_session.query(func.clock_timestamp()).scalar()
    db_conv.active_turn_token = uuid4()
    db_conv.active_turn_started_at = db_clock
    db_session.commit()

    blocked = client.delete(
        f"{conversations_url(startup['id'])}/{conv['id']}",
        headers=headers,
    )
    assert blocked.status_code == 409
    assert db_session.get(Conversation, conv["id"]) is not None

    # Expire the lease and confirm deletion succeeds.
    db_conv.active_turn_started_at = db_clock - timedelta(
        seconds=settings.conversation_turn_lease_seconds + 10
    )
    db_session.commit()

    allowed = client.delete(
        f"{conversations_url(startup['id'])}/{conv['id']}",
        headers=headers,
    )
    assert allowed.status_code == 204
    assert db_session.get(Conversation, conv["id"]) is None


def messages_url(startup_id, conversation_id):
    return f"{conversations_url(startup_id)}/{conversation_id}/messages"


def make_rag_answer(text="Revenue was INR 60 lakh.", doc_id=None, abstention=False):
    if abstention:
        return RAGAnswer(
            insufficient_evidence=True,
            claims=[],
            citations=[],
            abstention_reason="No relevant evidence found.",
        )
    return RAGAnswer(
        insufficient_evidence=False,
        claims=[AnswerClaim(text=text, citation_ids=["C1"])],
        citations=[
            AnswerCitation(
                citation_id="C1",
                chunk_id=uuid4(),
                document_id=doc_id or uuid4(),
                filename="report.pdf",
                page_number=1,
                source_location="page:1",
            )
        ],
        abstention_reason=None,
    )


def test_submit_message_multi_turn_auto_title_and_abstention(
    client,
    db_session,
    monkeypatch,
):
    headers = register_user(client, "msg-turn@example.com")
    startup = create_startup(client, headers)
    conv = client.post(conversations_url(startup["id"]), headers=headers).json()

    doc = Document(
        startup_id=startup["id"],
        filename="report.pdf",
        file_type="pdf",
        storage_path="report.pdf",
        processing_status="completed",
    )
    db_session.add(doc)
    db_session.commit()

    answer_service = Mock()
    answer_service.answer_question.side_effect = [
        make_rag_answer("FY25 revenue was INR 60 lakh.", doc_id=doc.id),
        make_rag_answer(abstention=True),
    ]
    factory = Mock(return_value=answer_service)
    monkeypatch.setattr(conversations_api, "get_rag_answer_service", factory)

    req1 = str(uuid4())
    turn1 = client.post(
        messages_url(startup["id"], conv["id"]),
        headers=headers,
        json={"question": "What was the FY25 revenue?", "client_request_id": req1},
    )
    assert turn1.status_code == 201
    t1 = turn1.json()
    assert t1["conversation"]["title"] == "What was the FY25 revenue?"
    assert t1["conversation"]["message_count"] == 2
    assert t1["conversation"]["has_active_turn"] is False
    assert t1["user_message"]["status"] == "completed"
    assert t1["user_message"]["sequence_number"] == 1
    assert t1["assistant_message"]["sequence_number"] == 2
    assert t1["assistant_message"]["answer_payload"]["citations"][0]["source_available"] is True

    # Inject a failed message to verify it is excluded from subsequent history.
    db_session.add(
        Message(
            conversation_id=conv["id"],
            sequence_number=3,
            role="user",
            status="failed",
            content="FAILED QUESTION",
            error_message="Failed earlier.",
            client_request_id=uuid4(),
            request_hash=sha256(b"FAILED QUESTION").hexdigest(),
        )
    )
    db_session.commit()

    req2 = str(uuid4())
    turn2 = client.post(
        messages_url(startup["id"], conv["id"]),
        headers=headers,
        json={"question": "What about valuation?", "client_request_id": req2},
    )
    assert turn2.status_code == 201
    t2 = turn2.json()
    assert t2["assistant_message"]["status"] == "completed"
    assert t2["assistant_message"]["answer_payload"]["insufficient_evidence"] is True

    second_call_history = answer_service.answer_question.call_args_list[1].kwargs[
        "conversation_history"
    ]
    assert [m["content"] for m in second_call_history] == [
        "What was the FY25 revenue?",
        "FY25 revenue was INR 60 lakh.",
    ]


def test_submit_message_ownership_skips_ai_factory(client, monkeypatch):
    owner_headers = register_user(client, "msg-owner@example.com")
    other_headers = register_user(client, "msg-other@example.com")
    startup = create_startup(client, owner_headers)
    conv = client.post(conversations_url(startup["id"]), headers=owner_headers).json()

    factory = Mock()
    monkeypatch.setattr(conversations_api, "get_rag_answer_service", factory)

    resp = client.post(
        messages_url(startup["id"], conv["id"]),
        headers=other_headers,
        json={"question": "Revenue?", "client_request_id": str(uuid4())},
    )
    assert resp.status_code == 404
    factory.assert_not_called()


def test_idempotency_completed_replay_and_hash_mismatch(
    client,
    monkeypatch,
):
    headers = register_user(client, "msg-idem@example.com")
    startup = create_startup(client, headers)
    conv = client.post(conversations_url(startup["id"]), headers=headers).json()

    answer_service = Mock()
    answer_service.answer_question.return_value = make_rag_answer()
    factory = Mock(return_value=answer_service)
    monkeypatch.setattr(conversations_api, "get_rag_answer_service", factory)

    req_id = str(uuid4())
    first = client.post(
        messages_url(startup["id"], conv["id"]),
        headers=headers,
        json={"question": "What is revenue?", "client_request_id": req_id},
    )
    assert first.status_code == 201
    assert factory.call_count == 1

    # Replay with exact same key and question -> 200 OK, 0 extra AI calls.
    replay = client.post(
        messages_url(startup["id"], conv["id"]),
        headers=headers,
        json={"question": "  What is revenue?  ", "client_request_id": req_id},
    )
    assert replay.status_code == 200
    assert replay.json()["assistant_message"]["id"] == first.json()["assistant_message"]["id"]
    assert factory.call_count == 1

    # Reuse same key with different question -> 409 Conflict, 0 extra AI calls.
    mismatch = client.post(
        messages_url(startup["id"], conv["id"]),
        headers=headers,
        json={"question": "Different question?", "client_request_id": req_id},
    )
    assert mismatch.status_code == 409
    assert factory.call_count == 1


def test_idempotency_pending_and_failed_replay_states(
    client,
    db_session,
    monkeypatch,
):
    headers = register_user(client, "msg-idem-states@example.com")
    startup = create_startup(client, headers)
    conv = client.post(conversations_url(startup["id"]), headers=headers).json()

    factory = Mock()
    monkeypatch.setattr(conversations_api, "get_rag_answer_service", factory)

    req_pending = uuid4()
    db_conv = db_session.get(Conversation, conv["id"])
    db_clock = db_session.query(func.clock_timestamp()).scalar()
    db_conv.active_turn_token = uuid4()
    db_conv.active_turn_started_at = db_clock
    db_session.add(
        Message(
            conversation_id=conv["id"],
            sequence_number=1,
            role="user",
            status="pending",
            content="Pending Q",
            client_request_id=req_pending,
            request_hash=sha256(b"Pending Q").hexdigest(),
        )
    )
    db_session.commit()

    # Discovery check: active turn reported cleanly.
    detail_active = client.get(
        f"{conversations_url(startup['id'])}/{conv['id']}",
        headers=headers,
    ).json()
    assert detail_active["conversation"]["has_active_turn"] is True
    assert detail_active["conversation"]["has_expired_turn"] is False

    # Replay while pending & active -> 409.
    assert (
        client.post(
            messages_url(startup["id"], conv["id"]),
            headers=headers,
            json={"question": "Pending Q", "client_request_id": str(req_pending)},
        ).status_code
        == 409
    )

    # Expire the lease -> discovery reports has_expired_turn=True.
    db_conv.active_turn_started_at = db_clock - timedelta(
        seconds=settings.conversation_turn_lease_seconds + 10
    )
    db_session.commit()

    detail_expired = client.get(
        f"{conversations_url(startup['id'])}/{conv['id']}",
        headers=headers,
    ).json()
    assert detail_expired["conversation"]["has_active_turn"] is False
    assert detail_expired["conversation"]["has_expired_turn"] is True

    # Replay of expired pending request -> marks failed, returns 503.
    expired_replay = client.post(
        messages_url(startup["id"], conv["id"]),
        headers=headers,
        json={"question": "Pending Q", "client_request_id": str(req_pending)},
    )
    assert expired_replay.status_code == 503

    # Replay of failed request -> 409 Conflict, 0 AI calls.
    failed_replay = client.post(
        messages_url(startup["id"], conv["id"]),
        headers=headers,
        json={"question": "Pending Q", "client_request_id": str(req_pending)},
    )
    assert failed_replay.status_code == 409
    factory.assert_not_called()


def test_generation_failure_persists_failed_user_message_and_releases_lease(
    client,
    db_session,
    monkeypatch,
):
    headers = register_user(client, "msg-fail@example.com")
    startup = create_startup(client, headers)
    conv = client.post(conversations_url(startup["id"]), headers=headers).json()

    answer_service = Mock()
    answer_service.answer_question.side_effect = TimeoutError(
        "secret internal Gemini host timed out"
    )
    monkeypatch.setattr(
        conversations_api,
        "get_rag_answer_service",
        lambda: answer_service,
    )

    resp = client.post(
        messages_url(startup["id"], conv["id"]),
        headers=headers,
        json={"question": "What is burn rate?", "client_request_id": str(uuid4())},
    )
    assert resp.status_code == 503
    assert "secret" not in resp.text

    detail = client.get(
        f"{conversations_url(startup['id'])}/{conv['id']}",
        headers=headers,
    ).json()
    assert detail["conversation"]["has_active_turn"] is False
    assert detail["conversation"]["has_expired_turn"] is False
    assert len(detail["messages"]) == 1
    assert detail["messages"][0]["status"] == "failed"
    assert "secret" not in detail["messages"][0]["error_message"]

    # Subsequent turn with a new client_request_id succeeds.
    answer_service.answer_question.side_effect = None
    answer_service.answer_question.return_value = make_rag_answer("Burn rate is $50k.")
    retry_resp = client.post(
        messages_url(startup["id"], conv["id"]),
        headers=headers,
        json={"question": "What is burn rate?", "client_request_id": str(uuid4())},
    )
    assert retry_resp.status_code == 201


def test_stale_worker_cannot_finalize_after_lease_expiry(
    client,
    db_session,
    monkeypatch,
):
    headers = register_user(client, "msg-expired-finalize@example.com")
    startup = create_startup(client, headers)
    conv = client.post(conversations_url(startup["id"]), headers=headers).json()

    class ExpiringAnswerService:
        def answer_question(self, db, startup_id, question, top_k=5, conversation_history=None):
            db_conv = db.get(Conversation, conv["id"])
            db_clock = db.query(func.clock_timestamp()).scalar()
            db_conv.active_turn_started_at = db_clock - timedelta(
                seconds=settings.conversation_turn_lease_seconds + 30
            )
            db.commit()
            return make_rag_answer("Late answer that must be discarded.")

    monkeypatch.setattr(
        conversations_api,
        "get_rag_answer_service",
        lambda: ExpiringAnswerService(),
    )

    resp = client.post(
        messages_url(startup["id"], conv["id"]),
        headers=headers,
        json={"question": "Slow question?", "client_request_id": str(uuid4())},
    )
    assert resp.status_code == 503

    db_session.expire_all()
    msgs = (
        db_session.query(Message)
        .filter(Message.conversation_id == conv["id"])
        .all()
    )
    assert len(msgs) == 1
    assert msgs[0].role == "user"
    assert msgs[0].status == "failed"
    db_conv = db_session.get(Conversation, conv["id"])
    assert db_conv.active_turn_token is None


@pytest.mark.parametrize("same_request_id", [False, True])
def test_concurrent_message_submissions_serialize_cleanly(
    test_engine,
    monkeypatch,
    same_request_id,
):
    SessionFactory = sessionmaker(bind=test_engine, expire_on_commit=False)

    user_id = None
    startup_id = None
    conv_id = None
    ai_calls = []
    ai_lock = Lock()
    started = Event()
    release = Event()
    barrier = Barrier(2)

    class BlockingAnswerService:
        def answer_question(self, db, startup_id, question, top_k=5, conversation_history=None):
            with ai_lock:
                ai_calls.append(question)
            started.set()
            assert release.wait(timeout=10)
            return make_rag_answer("Concurrent answer.")

    monkeypatch.setattr(
        conversations_api,
        "get_rag_answer_service",
        lambda: BlockingAnswerService(),
    )

    def override_get_db():
        with SessionFactory() as session:
            yield session

    app.dependency_overrides[get_db] = override_get_db

    try:
        with SessionFactory() as setup_db:
            user = User(
                email=f"conc-msg-{uuid4()}@example.test",
                password_hash="test-hash",
            )
            setup_db.add(user)
            setup_db.flush()

            startup = Startup(owner_id=user.id, name="Conc Startup")
            setup_db.add(startup)
            setup_db.flush()

            conv = Conversation(startup_id=startup.id)
            setup_db.add(conv)
            setup_db.commit()

            user_id = user.id
            startup_id = startup.id
            conv_id = conv.id

        headers = {"Authorization": f"Bearer {create_access_token(user_id)}"}
        shared_req_id = uuid4()

        def send_first():
            with TestClient(app) as c:
                barrier.wait(timeout=10)
                return c.post(
                    messages_url(str(startup_id), str(conv_id)),
                    headers=headers,
                    json={
                        "question": "What is revenue?",
                        "client_request_id": str(shared_req_id),
                    },
                )

        def send_second():
            with TestClient(app) as c:
                barrier.wait(timeout=10)
                assert started.wait(timeout=10)
                req_id = shared_req_id if same_request_id else uuid4()
                resp = c.post(
                    messages_url(str(startup_id), str(conv_id)),
                    headers=headers,
                    json={
                        "question": "What is revenue?" if same_request_id else "What is burn?",
                        "client_request_id": str(req_id),
                    },
                )
                release.set()
                return resp

        with ThreadPoolExecutor(max_workers=2) as executor:
            f1 = executor.submit(send_first)
            f2 = executor.submit(send_second)
            statuses = sorted([f1.result(timeout=20).status_code, f2.result(timeout=20).status_code])

        assert statuses == [201, 409]
        assert len(ai_calls) == 1

        with SessionFactory() as verify_db:
            msgs = (
                verify_db.query(Message)
                .filter(Message.conversation_id == conv_id)
                .order_by(Message.sequence_number.asc())
                .all()
            )
            assert [(m.role, m.status, m.sequence_number) for m in msgs] == [
                ("user", "completed", 1),
                ("assistant", "completed", 2),
            ]

    finally:
        release.set()
        app.dependency_overrides.pop(get_db, None)

        if conv_id is not None:
            with SessionFactory() as cleanup_db:
                cleanup_db.execute(delete(Message).where(Message.conversation_id == conv_id))
                cleanup_db.execute(delete(Conversation).where(Conversation.id == conv_id))
                cleanup_db.commit()
        if startup_id is not None:
            with SessionFactory() as cleanup_db:
                cleanup_db.execute(delete(Startup).where(Startup.id == startup_id))
                cleanup_db.commit()
        if user_id is not None:
            with SessionFactory() as cleanup_db:
                cleanup_db.execute(delete(User).where(User.id == user_id))
                cleanup_db.commit()
