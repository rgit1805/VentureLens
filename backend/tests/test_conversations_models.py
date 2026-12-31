from datetime import datetime, timezone
from hashlib import sha256
from uuid import uuid4

import pytest
from sqlalchemy.exc import IntegrityError

from app.db.models.conversation import Conversation
from app.db.models.message import Message
from app.db.models.startup import Startup
from app.db.models.user import User


def _hash(text: str) -> str:
    return sha256(text.encode("utf-8")).hexdigest()


def _create_user_and_startup(db_session):
    user = User(
        email=f"conv-test-{uuid4()}@example.test",
        password_hash="test-hash",
    )
    db_session.add(user)
    db_session.flush()

    startup = Startup(
        owner_id=user.id,
        name="Conversation Test Startup",
    )
    db_session.add(startup)
    db_session.flush()
    return user, startup


def _create_conversation(db_session, startup_id):
    conversation = Conversation(startup_id=startup_id)
    db_session.add(conversation)
    db_session.flush()
    return conversation


def _user_message_kwargs(
    conversation_id,
    sequence_number=1,
    status="pending",
    content="What is the revenue?",
    **overrides,
):
    data = {
        "conversation_id": conversation_id,
        "sequence_number": sequence_number,
        "role": "user",
        "status": status,
        "content": content,
        "answer_payload": None,
        "error_message": (
            "Generation failed." if status == "failed" else None
        ),
        "client_request_id": uuid4(),
        "request_hash": _hash(content),
    }
    data.update(overrides)
    return data


def _assistant_message_kwargs(
    conversation_id,
    sequence_number=2,
    **overrides,
):
    data = {
        "conversation_id": conversation_id,
        "sequence_number": sequence_number,
        "role": "assistant",
        "status": "completed",
        "content": "Revenue was 60 lakh.",
        "answer_payload": {
            "insufficient_evidence": False,
            "claims": [],
            "citations": [],
            "abstention_reason": None,
        },
        "error_message": None,
        "client_request_id": None,
        "request_hash": None,
    }
    data.update(overrides)
    return data


def _assert_integrity_error(db_session, record):
    with pytest.raises(IntegrityError):
        with db_session.begin_nested():
            db_session.add(record)
            db_session.flush()


def test_conversation_valid_with_null_lease(db_session):
    _, startup = _create_user_and_startup(db_session)
    conv = Conversation(startup_id=startup.id)
    db_session.add(conv)
    db_session.flush()

    assert conv.title == "New conversation"
    assert conv.active_turn_token is None
    assert conv.active_turn_started_at is None


def test_conversation_valid_with_both_lease_fields_populated(db_session):
    _, startup = _create_user_and_startup(db_session)
    conv = Conversation(
        startup_id=startup.id,
        active_turn_token=uuid4(),
        active_turn_started_at=datetime.now(timezone.utc),
    )
    db_session.add(conv)
    db_session.flush()

    assert conv.active_turn_token is not None
    assert conv.active_turn_started_at is not None


@pytest.mark.parametrize(
    ("token", "started_at"),
    [
        (uuid4(), None),
        (None, datetime.now(timezone.utc)),
    ],
)
def test_conversation_rejects_unpaired_lease_fields(
    db_session,
    token,
    started_at,
):
    _, startup = _create_user_and_startup(db_session)
    conv = Conversation(
        startup_id=startup.id,
        active_turn_token=token,
        active_turn_started_at=started_at,
    )
    _assert_integrity_error(db_session, conv)


@pytest.mark.parametrize("status_value", ["pending", "completed", "failed"])
def test_valid_user_messages_accepted(db_session, status_value):
    _, startup = _create_user_and_startup(db_session)
    conv = _create_conversation(db_session, startup.id)

    msg = Message(**_user_message_kwargs(conv.id, status=status_value))
    db_session.add(msg)
    db_session.flush()

    assert msg.id is not None
    assert msg.status == status_value


def test_valid_completed_assistant_message_accepted(db_session):
    _, startup = _create_user_and_startup(db_session)
    conv = _create_conversation(db_session, startup.id)

    msg = Message(**_assistant_message_kwargs(conv.id, sequence_number=1))
    db_session.add(msg)
    db_session.flush()

    assert msg.id is not None


@pytest.mark.parametrize(
    "overrides",
    [
        {"status": "pending"},
        {"status": "failed", "error_message": "boom"},
        {"answer_payload": None},
        {"client_request_id": uuid4()},
        {"request_hash": _hash("unexpected")},
    ],
)
def test_invalid_assistant_messages_rejected(db_session, overrides):
    _, startup = _create_user_and_startup(db_session)
    conv = _create_conversation(db_session, startup.id)

    msg = Message(**_assistant_message_kwargs(conv.id, sequence_number=1, **overrides))
    _assert_integrity_error(db_session, msg)


@pytest.mark.parametrize(
    "overrides",
    [
        {"answer_payload": {"claims": []}},
        {"client_request_id": None},
        {"request_hash": None},
        {"request_hash": "short"},
        {"status": "failed", "error_message": None},
        {"status": "failed", "error_message": "   "},
        {"status": "pending", "error_message": "should be null"},
        {"status": "completed", "error_message": "should be null"},
        {"sequence_number": 0},
        {"sequence_number": -1},
        {"role": "system"},
        {"status": "cancelled"},
    ],
)
def test_invalid_user_messages_rejected(db_session, overrides):
    _, startup = _create_user_and_startup(db_session)
    conv = _create_conversation(db_session, startup.id)

    msg = Message(**_user_message_kwargs(conv.id, **overrides))
    _assert_integrity_error(db_session, msg)


def test_duplicate_sequence_number_rejected(db_session):
    _, startup = _create_user_and_startup(db_session)
    conv = _create_conversation(db_session, startup.id)

    db_session.add(Message(**_user_message_kwargs(conv.id, sequence_number=1, status="completed")))
    db_session.flush()

    duplicate = Message(**_user_message_kwargs(conv.id, sequence_number=1, status="completed"))
    _assert_integrity_error(db_session, duplicate)


def test_duplicate_client_request_id_rejected_and_multiple_nulls_allowed(db_session):
    _, startup = _create_user_and_startup(db_session)
    conv = _create_conversation(db_session, startup.id)
    shared_request_id = uuid4()

    db_session.add(
        Message(
            **_user_message_kwargs(
                conv.id,
                sequence_number=1,
                status="completed",
                client_request_id=shared_request_id,
            )
        )
    )
    db_session.flush()

    duplicate = Message(
        **_user_message_kwargs(
            conv.id,
            sequence_number=2,
            status="completed",
            client_request_id=shared_request_id,
        )
    )
    _assert_integrity_error(db_session, duplicate)

    # Multiple assistant rows with NULL client_request_id must succeed.
    db_session.add_all(
        [
            Message(**_assistant_message_kwargs(conv.id, sequence_number=3)),
            Message(**_assistant_message_kwargs(conv.id, sequence_number=4)),
        ]
    )
    db_session.flush()


def test_single_pending_user_message_partial_index(db_session):
    _, startup = _create_user_and_startup(db_session)
    conv = _create_conversation(db_session, startup.id)

    # Multiple completed and failed user messages are allowed.
    db_session.add_all(
        [
            Message(**_user_message_kwargs(conv.id, sequence_number=1, status="completed")),
            Message(**_user_message_kwargs(conv.id, sequence_number=2, status="failed")),
            Message(**_user_message_kwargs(conv.id, sequence_number=3, status="pending")),
        ]
    )
    db_session.flush()

    # A second pending user message in the same conversation must fail.
    second_pending = Message(
        **_user_message_kwargs(conv.id, sequence_number=4, status="pending")
    )
    _assert_integrity_error(db_session, second_pending)
