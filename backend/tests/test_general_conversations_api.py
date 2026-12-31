import os
import subprocess
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from hashlib import sha256
from pathlib import Path
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session, sessionmaker

from app.ai.generation.general_gemini import (
    GeneralGenerationError,
    GeneralGenerationResult,
)
from app.api.dependencies import get_current_user
from app.api.v1 import general_conversations as gc_api
from app.core.config import settings
from app.db.models.general_conversation import GeneralConversation
from app.db.models.general_message import GeneralMessage
from app.db.models.user import User
from app.db.session import get_db
from app.main import app
from app.services.general_conversation_service import (
    GeneralActiveTurnError,
    GeneralConversationService,
    GeneralDuplicatePendingRequestError,
    GeneralFailedRequestReplayError,
    GeneralIdempotencyConflictError,
    GeneralTurnExpiredError,
    GeneralTurnFinalizationConflictError,
    GeneralTurnGenerationFailedError,
)
from app.services.general_rate_limiter import (
    GeneralAssistantRateLimiter,
    RateLimitBackendUnavailableError,
    RateLimitExceededError,
)
from tests.test_general_rate_limiter import _FakeRedis

BACKEND_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = BACKEND_DIR.parent
ALEMBIC_INI = REPO_ROOT / "alembic.ini"
GENERAL_HEAD = "8c9d0e1f2a3b"


def _run_alembic(db_url: str, *args: str) -> None:
    env = os.environ.copy()
    env["DATABASE_URL"] = db_url
    result = subprocess.run(
        [sys.executable, "-m", "alembic", "-c", str(ALEMBIC_INI), *args],
        cwd=str(REPO_ROOT),
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    if result.returncode != 0:
        raise AssertionError(
            f"alembic {' '.join(args)} failed:\n{result.stdout}\n{result.stderr}"
        )


@pytest.fixture(scope="module")
def ga_engine():
    base_url = make_url(settings.database_url)
    admin_url = base_url.set(database="postgres")
    temp_db_name = f"venturelens_ga_api_{uuid4().hex[:10]}"
    temp_url = base_url.set(database=temp_db_name)

    admin_engine = create_engine(admin_url, isolation_level="AUTOCOMMIT")
    temp_engine = None
    try:
        with admin_engine.connect() as conn:
            conn.execute(text(f'CREATE DATABASE "{temp_db_name}"'))
        temp_engine = create_engine(temp_url)
        with temp_engine.begin() as conn:
            conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
        _run_alembic(temp_url.render_as_string(hide_password=False), "upgrade", GENERAL_HEAD)
        yield temp_engine
    finally:
        if temp_engine is not None:
            temp_engine.dispose()
        with admin_engine.connect() as conn:
            conn.execute(
                text(
                    "SELECT pg_terminate_backend(pid) FROM pg_stat_activity "
                    "WHERE datname = :dbname AND pid <> pg_backend_pid()"
                ),
                {"dbname": temp_db_name},
            )
            conn.execute(text(f'DROP DATABASE IF EXISTS "{temp_db_name}"'))
        admin_engine.dispose()


@pytest.fixture
def ga_session_factory(ga_engine):
    return sessionmaker(bind=ga_engine, autoflush=False, autocommit=False)


@pytest.fixture
def ga_users(ga_session_factory):
    with ga_session_factory() as db:
        owner = User(email=f"ga-owner-{uuid4()}@example.com", password_hash="hash")
        other = User(email=f"ga-other-{uuid4()}@example.com", password_hash="hash")
        db.add_all([owner, other])
        db.commit()
        db.refresh(owner)
        db.refresh(other)
        yield owner, other
        # Clean only created test rows inside disposable DB
        db.query(GeneralMessage).filter(
            GeneralMessage.conversation_id.in_(
                db.query(GeneralConversation.id).filter(
                    GeneralConversation.owner_id.in_([owner.id, other.id])
                )
            )
        ).delete(synchronize_session=False)
        db.query(GeneralConversation).filter(
            GeneralConversation.owner_id.in_([owner.id, other.id])
        ).delete(synchronize_session=False)
        db.query(User).filter(User.id.in_([owner.id, other.id])).delete(
            synchronize_session=False
        )
        db.commit()


class _StubProvider:
    def __init__(self, reply="Here is a clear plain-text answer.", delay=0.0, error=None):
        self.reply = reply
        self.delay = delay
        self.error = error
        self.calls = 0

    def generate(self, prompt: str) -> GeneralGenerationResult:
        self.calls += 1
        if self.delay:
            time.sleep(self.delay)
        if self.error is not None:
            raise self.error
        return GeneralGenerationResult(text=self.reply, model_name="gemini-2.5-flash")


def _make_client(session_factory, current_user, rate_limiter):
    def override_get_db():
        db = session_factory()
        try:
            yield db
        finally:
            db.close()

    def override_get_user():
        return current_user

    def override_get_limiter():
        return rate_limiter

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_current_user] = override_get_user
    app.dependency_overrides[gc_api.get_general_rate_limiter] = override_get_limiter
    return TestClient(app)


def test_unauthenticated_access_rejected():
    app.dependency_overrides.clear()
    client = TestClient(app)
    assert client.get("/api/v1/assistant/conversations").status_code == 401
    assert client.post("/api/v1/assistant/conversations").status_code == 401


def test_crud_and_cross_user_isolation(ga_session_factory, ga_users):
    owner, other = ga_users
    limiter = GeneralAssistantRateLimiter(redis_client=_FakeRedis())
    try:
        owner_client = _make_client(ga_session_factory, owner, limiter)
        created = owner_client.post(
            "/api/v1/assistant/conversations",
            json={"title": "  Unit Economics  "},
        )
        assert created.status_code == 201
        conv_id = created.json()["id"]
        assert created.json()["title"] == "Unit Economics"

        listed = owner_client.get("/api/v1/assistant/conversations")
        assert listed.status_code == 200
        assert listed.json()["total"] == 1

        detail = owner_client.get(f"/api/v1/assistant/conversations/{conv_id}")
        assert detail.status_code == 200
        assert detail.json()["messages"] == []

        renamed = owner_client.patch(
            f"/api/v1/assistant/conversations/{conv_id}",
            json={"title": "Renamed Topic"},
        )
        assert renamed.status_code == 200
        assert renamed.json()["title"] == "Renamed Topic"

        # Another user receives 404 on every conversation endpoint.
        other_client = _make_client(ga_session_factory, other, limiter)
        assert other_client.get(f"/api/v1/assistant/conversations/{conv_id}").status_code == 404
        assert (
            other_client.patch(
                f"/api/v1/assistant/conversations/{conv_id}",
                json={"title": "Hijacked"},
            ).status_code
            == 404
        )
        assert other_client.delete(f"/api/v1/assistant/conversations/{conv_id}").status_code == 404
        assert (
            other_client.post(
                f"/api/v1/assistant/conversations/{conv_id}/messages",
                json={"content": "Nope", "client_request_id": str(uuid4())},
            ).status_code
            == 404
        )

        # Switch dependency override back to owner for validation and delete checks.
        owner_client = _make_client(ga_session_factory, owner, limiter)

        # Validation rejects empty/oversized inputs.
        assert (
            owner_client.patch(
                f"/api/v1/assistant/conversations/{conv_id}",
                json={"title": "   "},
            ).status_code
            == 422
        )
        assert (
            owner_client.post(
                f"/api/v1/assistant/conversations/{conv_id}/messages",
                json={"content": "x" * 4001, "client_request_id": str(uuid4())},
            ).status_code
            == 422
        )

        # Owner delete succeeds.
        assert owner_client.delete(f"/api/v1/assistant/conversations/{conv_id}").status_code == 204
        assert owner_client.get(f"/api/v1/assistant/conversations/{conv_id}").status_code == 404
    finally:
        app.dependency_overrides.clear()


def test_message_lifecycle_idempotency_failure_and_replay_quota(
    ga_session_factory,
    ga_users,
    monkeypatch,
):
    owner, _ = ga_users
    fake_redis = _FakeRedis()
    limiter = GeneralAssistantRateLimiter(
        redis_client=fake_redis,
        per_minute_limit=2,
        daily_quota=10,
        max_concurrent_turns=2,
    )
    stub = _StubProvider(reply="CAC payback is the months to recover CAC.")
    monkeypatch.setattr(gc_api, "get_general_generation_provider", lambda: stub)

    try:
        client = _make_client(ga_session_factory, owner, limiter)
        conv_id = client.post("/api/v1/assistant/conversations").json()["id"]
        req_id = str(uuid4())

        # New turn -> 201
        r1 = client.post(
            f"/api/v1/assistant/conversations/{conv_id}/messages",
            json={"content": "  Explain CAC payback  ", "client_request_id": req_id},
        )
        assert r1.status_code == 201
        data = r1.json()
        assert data["user_message"]["status"] == "completed"
        assert data["user_message"]["content"] == "Explain CAC payback"
        assert data["assistant_message"]["content"] == "CAC payback is the months to recover CAC."
        assert data["assistant_message"]["model_name"] == "gemini-2.5-flash"
        assert stub.calls == 1

        # Exact replay -> 200, no extra provider call, no extra quota used.
        r_replay = client.post(
            f"/api/v1/assistant/conversations/{conv_id}/messages",
            json={"content": "Explain CAC payback", "client_request_id": req_id},
        )
        assert r_replay.status_code == 200
        assert r_replay.json()["assistant_message"]["id"] == data["assistant_message"]["id"]
        assert stub.calls == 1

        # Same request ID with different content -> 409.
        r_conflict = client.post(
            f"/api/v1/assistant/conversations/{conv_id}/messages",
            json={"content": "Different message", "client_request_id": req_id},
        )
        assert r_conflict.status_code == 409
        assert r_conflict.headers.get("X-Error-Code") == "idempotency_conflict"

        # Provider failure -> 503 with sanitized error; replay -> 409.
        failing_stub = _StubProvider(error=GeneralGenerationError("SECRET_TOKEN_XYZ"))
        monkeypatch.setattr(gc_api, "get_general_generation_provider", lambda: failing_stub)
        fail_req_id = str(uuid4())
        r_fail = client.post(
            f"/api/v1/assistant/conversations/{conv_id}/messages",
            json={"content": "Trigger failure", "client_request_id": fail_req_id},
        )
        assert r_fail.status_code == 503
        assert "SECRET_TOKEN_XYZ" not in r_fail.text
        assert r_fail.headers.get("X-Error-Code") == "generation_failed"

        r_fail_replay = client.post(
            f"/api/v1/assistant/conversations/{conv_id}/messages",
            json={"content": "Trigger failure", "client_request_id": fail_req_id},
        )
        assert r_fail_replay.status_code == 409
        assert r_fail_replay.headers.get("X-Error-Code") == "failed_replay"

        # Quota of 2/min now exhausted -> 429 with Retry-After.
        r_limited = client.post(
            f"/api/v1/assistant/conversations/{conv_id}/messages",
            json={"content": "Third request", "client_request_id": str(uuid4())},
        )
        assert r_limited.status_code == 429
        assert "Retry-After" in r_limited.headers
        assert r_limited.headers.get("X-Error-Code") == "rate_limited"
    finally:
        app.dependency_overrides.clear()


def test_expired_lease_recovery_and_stale_worker_protection(ga_session_factory, ga_users):
    owner, _ = ga_users
    svc = GeneralConversationService()
    limiter = GeneralAssistantRateLimiter(redis_client=_FakeRedis())

    with ga_session_factory() as db:
        conv = svc.create_conversation(db=db, owner_id=owner.id, title="Lease Test")
        old_token = uuid4()
        expired_time = datetime.now(timezone.utc) - timedelta(
            seconds=settings.general_assistant_turn_lease_seconds + 60
        )
        db.query(GeneralConversation).filter(GeneralConversation.id == conv.id).update(
            {
                GeneralConversation.active_turn_token: old_token,
                GeneralConversation.active_turn_started_at: expired_time,
            }
        )
        stale_user_msg = GeneralMessage(
            conversation_id=conv.id,
            sequence_number=1,
            role="user",
            status="pending",
            content="Old hung question",
            client_request_id=uuid4(),
            request_hash="a" * 64,
        )
        db.add(stale_user_msg)
        db.commit()
        stale_msg_id = stale_user_msg.id

        # Stale worker trying to finalize after expiry fails safely.
        with pytest.raises(GeneralTurnFinalizationConflictError):
            svc._finalize_success(
                db=db,
                owner_id=owner.id,
                conversation_id=conv.id,
                user_message_id=stale_msg_id,
                turn_token=uuid4(),
                generation_result=GeneralGenerationResult(text="stale", model_name="gemini-2.5-flash"),
            )

        # New submission recovers the expired pending message and completes.
        turn, is_new = svc.submit_message(
            db=db,
            owner_id=owner.id,
            conversation_id=conv.id,
            content="Fresh question",
            client_request_id=uuid4(),
            provider_factory=lambda: _StubProvider(reply="Fresh answer"),
            rate_limiter=limiter,
        )
        assert is_new is True
        assert turn.assistant_message.content == "Fresh answer"

        old_msg = db.get(GeneralMessage, stale_msg_id)
        assert old_msg.status == "failed"
        assert old_msg.error_message is not None


def test_concurrent_submissions_only_one_claims_turn(ga_session_factory, ga_users):
    owner, _ = ga_users
    svc = GeneralConversationService()
    limiter = GeneralAssistantRateLimiter(
        redis_client=_FakeRedis(),
        per_minute_limit=10,
        daily_quota=10,
        max_concurrent_turns=5,
    )
    with ga_session_factory() as db:
        conv = svc.create_conversation(db=db, owner_id=owner.id, title="Race Test")
        conv_id = conv.id

    barrier = threading.Barrier(2)

    def worker(idx: int):
        with ga_session_factory() as worker_db:
            barrier.wait(timeout=5)
            try:
                resp, is_new = svc.submit_message(
                    db=worker_db,
                    owner_id=owner.id,
                    conversation_id=conv_id,
                    content=f"Concurrent message {idx}",
                    client_request_id=uuid4(),
                    provider_factory=lambda: _StubProvider(
                        reply=f"Answer {idx}", delay=0.2
                    ),
                    rate_limiter=limiter,
                )
                return ("ok", is_new, resp.assistant_message.content)
            except Exception as exc:
                return ("err", type(exc).__name__, str(exc))

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(worker, [1, 2]))

    outcomes = [r[0] for r in results]
    assert outcomes.count("ok") == 1
    assert outcomes.count("err") == 1


def test_active_turn_and_pending_duplicate_conflict_codes(ga_session_factory, ga_users):
    owner, _ = ga_users
    svc = GeneralConversationService()
    limiter = GeneralAssistantRateLimiter(
        redis_client=_FakeRedis(),
        per_minute_limit=10,
        daily_quota=10,
        max_concurrent_turns=5,
    )

    # active_turn: the conversation already holds a live turn lease.
    with ga_session_factory() as db:
        active_conv = svc.create_conversation(
            db=db, owner_id=owner.id, title="Active Lease"
        )
        active_conv_id = active_conv.id
        db.query(GeneralConversation).filter(
            GeneralConversation.id == active_conv_id
        ).update(
            {
                GeneralConversation.active_turn_token: uuid4(),
                GeneralConversation.active_turn_started_at: datetime.now(
                    timezone.utc
                ),
            }
        )
        db.commit()

    # pending_duplicate: an identical request id is mid-flight.
    pending_content = "Already being processed"
    pending_req_id = uuid4()
    with ga_session_factory() as db:
        pending_conv = svc.create_conversation(
            db=db, owner_id=owner.id, title="Pending Turn"
        )
        pending_conv_id = pending_conv.id
        db.add(
            GeneralMessage(
                conversation_id=pending_conv_id,
                sequence_number=1,
                role="user",
                status="pending",
                content=pending_content,
                client_request_id=pending_req_id,
                request_hash=sha256(
                    pending_content.encode("utf-8")
                ).hexdigest(),
            )
        )
        db.query(GeneralConversation).filter(
            GeneralConversation.id == pending_conv_id
        ).update(
            {
                GeneralConversation.active_turn_token: uuid4(),
                GeneralConversation.active_turn_started_at: datetime.now(
                    timezone.utc
                ),
            }
        )
        db.commit()

    try:
        client = _make_client(ga_session_factory, owner, limiter)

        active_resp = client.post(
            f"/api/v1/assistant/conversations/{active_conv_id}/messages",
            json={"content": "A brand new question", "client_request_id": str(uuid4())},
        )
        assert active_resp.status_code == 409
        assert active_resp.headers.get("X-Error-Code") == "active_turn"

        pending_resp = client.post(
            f"/api/v1/assistant/conversations/{pending_conv_id}/messages",
            json={
                "content": pending_content,
                "client_request_id": str(pending_req_id),
            },
        )
        assert pending_resp.status_code == 409
        assert pending_resp.headers.get("X-Error-Code") == "pending_duplicate"
    finally:
        app.dependency_overrides.clear()


@pytest.mark.parametrize(
    "exc_factory, expected_status, expected_code",
    [
        (lambda: GeneralActiveTurnError("MUTATED active message"), 409, "active_turn"),
        (
            lambda: GeneralDuplicatePendingRequestError("MUTATED pending message"),
            409,
            "pending_duplicate",
        ),
        (
            lambda: GeneralFailedRequestReplayError("MUTATED replay message"),
            409,
            "failed_replay",
        ),
        (
            lambda: GeneralIdempotencyConflictError("MUTATED idempotency message"),
            409,
            "idempotency_conflict",
        ),
        (
            lambda: GeneralTurnFinalizationConflictError("MUTATED finalize message"),
            409,
            "turn_finalization_conflict",
        ),
        (lambda: GeneralTurnExpiredError("MUTATED expired message"), 503, "turn_expired"),
        (
            lambda: GeneralTurnGenerationFailedError("MUTATED generation message"),
            503,
            "generation_failed",
        ),
        (
            lambda: RateLimitBackendUnavailableError("MUTATED limiter message"),
            503,
            "rate_limit_unavailable",
        ),
        (
            lambda: RateLimitExceededError("MUTATED rate message", 37),
            429,
            "rate_limited",
        ),
    ],
)
def test_error_code_discriminator_is_independent_of_message_text(
    ga_session_factory,
    ga_users,
    monkeypatch,
    exc_factory,
    expected_status,
    expected_code,
):
    owner, _ = ga_users
    limiter = GeneralAssistantRateLimiter(redis_client=_FakeRedis())

    def boom(*args, **kwargs):
        raise exc_factory()

    # Force each domain condition at the service boundary and assert the HTTP
    # discriminator is derived from the exception type, not the message prose.
    monkeypatch.setattr(gc_api._service, "submit_message", boom)

    try:
        client = _make_client(ga_session_factory, owner, limiter)
        response = client.post(
            f"/api/v1/assistant/conversations/{uuid4()}/messages",
            json={
                "content": "Classification must not depend on prose",
                "client_request_id": str(uuid4()),
            },
        )
        assert response.status_code == expected_status
        assert response.headers.get("X-Error-Code") == expected_code
        assert "MUTATED" in response.text
    finally:
        app.dependency_overrides.clear()
