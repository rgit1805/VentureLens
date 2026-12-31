import os
import subprocess
import sys
from datetime import datetime, timezone
from hashlib import sha256
from pathlib import Path
from uuid import uuid4

import pytest
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.models.general_conversation import GeneralConversation
from app.db.models.general_message import GeneralMessage
from app.db.models.user import User

BACKEND_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = BACKEND_DIR.parent
ALEMBIC_INI = REPO_ROOT / "alembic.ini"
RESEARCH_HEAD = "7b8c9d0e1f2a"
GENERAL_HEAD = "8c9d0e1f2a3b"


def _hash(value: str) -> str:
    return sha256(value.encode("utf-8")).hexdigest()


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
            f"alembic {' '.join(args)} failed (code {result.returncode}):\n"
            f"STDOUT:\n{result.stdout}\nSTDERR:\n{result.stderr}"
        )


def _table_names(engine) -> set[str]:
    return set(inspect(engine).get_table_names())


def _index_names(engine, table_name: str) -> set[str]:
    return {idx["name"] for idx in inspect(engine).get_indexes(table_name)}


def _check_constraint_names(engine, table_name: str) -> set[str]:
    return {
        chk["name"]
        for chk in inspect(engine).get_check_constraints(table_name)
    }


def _unique_constraint_names(engine, table_name: str) -> set[str]:
    return {
        uq["name"]
        for uq in inspect(engine).get_unique_constraints(table_name)
    }


@pytest.fixture(scope="module")
def disposable_db():
    """Create a disposable PostgreSQL DB for isolated migration & model tests."""
    base_url = make_url(settings.database_url)
    admin_url = base_url.set(database="postgres")
    temp_db_name = f"venturelens_ga_test_{uuid4().hex[:10]}"
    temp_url = base_url.set(database=temp_db_name)

    if temp_db_name in {base_url.database, "venturelens_test", "postgres"}:
        raise RuntimeError(f"Refusing to use non-disposable DB: {temp_db_name}")

    admin_engine = create_engine(admin_url, isolation_level="AUTOCOMMIT")
    temp_engine = None
    try:
        with admin_engine.connect() as conn:
            conn.execute(text(f'CREATE DATABASE "{temp_db_name}"'))

        temp_engine = create_engine(temp_url)
        with temp_engine.begin() as conn:
            conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))

        temp_url_str = temp_url.render_as_string(hide_password=False)
        _run_alembic(temp_url_str, "upgrade", RESEARCH_HEAD)
        _run_alembic(temp_url_str, "upgrade", GENERAL_HEAD)

        yield temp_engine, temp_url_str
    finally:
        if temp_engine is not None:
            temp_engine.dispose()
        with admin_engine.connect() as conn:
            conn.execute(
                text(
                    "SELECT pg_terminate_backend(pid) "
                    "FROM pg_stat_activity "
                    "WHERE datname = :dbname AND pid <> pg_backend_pid()"
                ),
                {"dbname": temp_db_name},
            )
            conn.execute(text(f'DROP DATABASE IF EXISTS "{temp_db_name}"'))
        admin_engine.dispose()


@pytest.fixture
def ga_session(disposable_db):
    engine, _ = disposable_db
    connection = engine.connect()
    transaction = connection.begin()
    session = Session(bind=connection, join_transaction_mode="create_savepoint")
    try:
        yield session
    finally:
        session.close()
        if transaction.is_active:
            transaction.rollback()
        connection.close()


def _create_user(session: Session) -> User:
    user = User(
        email=f"ga-test-{uuid4()}@example.com",
        password_hash="test-hash",
    )
    session.add(user)
    session.flush()
    return user


def _create_conversation(session: Session, owner_id) -> GeneralConversation:
    conversation = GeneralConversation(owner_id=owner_id)
    session.add(conversation)
    session.flush()
    return conversation


def _user_message_kwargs(
    conversation_id,
    sequence_number=1,
    status="pending",
    content="Explain unit economics for B2B SaaS.",
    **overrides,
):
    data = {
        "conversation_id": conversation_id,
        "sequence_number": sequence_number,
        "role": "user",
        "status": status,
        "content": content,
        "error_message": "Generation failed." if status == "failed" else None,
        "client_request_id": uuid4(),
        "request_hash": _hash(content),
        "model_name": None,
    }
    data.update(overrides)
    return data


def _assistant_message_kwargs(
    conversation_id,
    sequence_number=2,
    content="Unit economics measure revenue and cost per customer.",
    **overrides,
):
    data = {
        "conversation_id": conversation_id,
        "sequence_number": sequence_number,
        "role": "assistant",
        "status": "completed",
        "content": content,
        "error_message": None,
        "client_request_id": None,
        "request_hash": None,
        "model_name": "gemini-2.5-flash",
    }
    data.update(overrides)
    return data


def _assert_integrity_error(session: Session, record):
    with pytest.raises(IntegrityError):
        with session.begin_nested():
            session.add(record)
            session.flush()


def test_migration_upgrade_downgrade_roundtrip(disposable_db):
    engine, db_url = disposable_db

    # Upgraded state: both new tables + existing research tables present.
    tables = _table_names(engine)
    assert "general_conversations" in tables
    assert "general_messages" in tables
    assert "conversations" in tables
    assert "messages" in tables

    assert "ix_general_conversations_owner_updated_at_id" in _index_names(
        engine, "general_conversations"
    )
    assert "ck_general_conversations_active_turn_pair" in _check_constraint_names(
        engine, "general_conversations"
    )

    msg_indexes = _index_names(engine, "general_messages")
    assert "uq_general_messages_conversation_client_request" in msg_indexes
    assert "uq_general_messages_conversation_single_pending_user" in msg_indexes
    assert "uq_general_messages_conversation_sequence" in _unique_constraint_names(
        engine, "general_messages"
    )

    msg_checks = _check_constraint_names(engine, "general_messages")
    assert {
        "ck_general_messages_sequence_number_positive",
        "ck_general_messages_valid_role",
        "ck_general_messages_valid_status",
        "ck_general_messages_role_contract",
        "ck_general_messages_failed_error_message",
    }.issubset(msg_checks)

    # Downgrade removes only general assistant tables; research tables remain intact.
    _run_alembic(db_url, "downgrade", RESEARCH_HEAD)
    tables_after_down = _table_names(engine)
    assert "general_conversations" not in tables_after_down
    assert "general_messages" not in tables_after_down
    assert "conversations" in tables_after_down
    assert "messages" in tables_after_down

    # Re-upgrade succeeds cleanly.
    _run_alembic(db_url, "upgrade", GENERAL_HEAD)
    tables_after_up = _table_names(engine)
    assert "general_conversations" in tables_after_up
    assert "general_messages" in tables_after_up
    assert "conversations" in tables_after_up
    assert "messages" in tables_after_up


def test_general_conversation_valid_with_null_lease(ga_session):
    user = _create_user(ga_session)
    conv = GeneralConversation(owner_id=user.id)
    ga_session.add(conv)
    ga_session.flush()

    assert conv.title == "New conversation"
    assert conv.active_turn_token is None
    assert conv.active_turn_started_at is None
    assert conv.created_at is not None
    assert conv.updated_at is not None


def test_general_conversation_valid_with_both_lease_fields(ga_session):
    user = _create_user(ga_session)
    conv = GeneralConversation(
        owner_id=user.id,
        title="Market sizing discussion",
        active_turn_token=uuid4(),
        active_turn_started_at=datetime.now(timezone.utc),
    )
    ga_session.add(conv)
    ga_session.flush()

    assert conv.active_turn_token is not None
    assert conv.active_turn_started_at is not None


@pytest.mark.parametrize(
    ("token", "started_at"),
    [
        (uuid4(), None),
        (None, datetime.now(timezone.utc)),
    ],
)
def test_general_conversation_rejects_unpaired_lease_fields(
    ga_session,
    token,
    started_at,
):
    user = _create_user(ga_session)
    conv = GeneralConversation(
        owner_id=user.id,
        active_turn_token=token,
        active_turn_started_at=started_at,
    )
    _assert_integrity_error(ga_session, conv)


@pytest.mark.parametrize("status_value", ["pending", "completed", "failed"])
def test_valid_general_user_messages_accepted(ga_session, status_value):
    user = _create_user(ga_session)
    conv = _create_conversation(ga_session, user.id)

    msg = GeneralMessage(**_user_message_kwargs(conv.id, status=status_value))
    ga_session.add(msg)
    ga_session.flush()

    assert msg.id is not None
    assert msg.status == status_value
    assert msg.model_name is None


@pytest.mark.parametrize("model_name", ["gemini-2.5-flash", None])
def test_valid_completed_general_assistant_messages_accepted(
    ga_session,
    model_name,
):
    user = _create_user(ga_session)
    conv = _create_conversation(ga_session, user.id)

    msg = GeneralMessage(
        **_assistant_message_kwargs(
            conv.id,
            sequence_number=1,
            model_name=model_name,
        )
    )
    ga_session.add(msg)
    ga_session.flush()

    assert msg.id is not None
    assert msg.model_name == model_name


@pytest.mark.parametrize(
    "overrides",
    [
        {"status": "pending"},
        {"status": "failed", "error_message": "Provider failed."},
        {"error_message": "Unexpected error"},
        {"client_request_id": uuid4()},
        {"request_hash": _hash("unexpected")},
        {"model_name": "   "},
    ],
)
def test_invalid_general_assistant_messages_rejected(ga_session, overrides):
    user = _create_user(ga_session)
    conv = _create_conversation(ga_session, user.id)

    msg = GeneralMessage(
        **_assistant_message_kwargs(conv.id, sequence_number=1, **overrides)
    )
    _assert_integrity_error(ga_session, msg)


@pytest.mark.parametrize(
    "overrides",
    [
        {"model_name": "gemini-2.5-flash"},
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
def test_invalid_general_user_messages_rejected(ga_session, overrides):
    user = _create_user(ga_session)
    conv = _create_conversation(ga_session, user.id)

    msg = GeneralMessage(**_user_message_kwargs(conv.id, **overrides))
    _assert_integrity_error(ga_session, msg)


def test_duplicate_sequence_number_rejected(ga_session):
    user = _create_user(ga_session)
    conv = _create_conversation(ga_session, user.id)

    ga_session.add(
        GeneralMessage(
            **_user_message_kwargs(conv.id, sequence_number=1, status="completed")
        )
    )
    ga_session.flush()

    duplicate = GeneralMessage(
        **_user_message_kwargs(conv.id, sequence_number=1, status="completed")
    )
    _assert_integrity_error(ga_session, duplicate)


def test_client_request_id_unique_per_conversation_only(ga_session):
    user = _create_user(ga_session)
    conv_a = _create_conversation(ga_session, user.id)
    conv_b = _create_conversation(ga_session, user.id)
    shared_request_id = uuid4()

    ga_session.add(
        GeneralMessage(
            **_user_message_kwargs(
                conv_a.id,
                sequence_number=1,
                status="completed",
                client_request_id=shared_request_id,
            )
        )
    )
    ga_session.flush()

    # Duplicate inside same conversation must fail.
    duplicate_same = GeneralMessage(
        **_user_message_kwargs(
            conv_a.id,
            sequence_number=2,
            status="completed",
            client_request_id=shared_request_id,
        )
    )
    _assert_integrity_error(ga_session, duplicate_same)

    # Same client_request_id in a different conversation must succeed.
    same_other_conv = GeneralMessage(
        **_user_message_kwargs(
            conv_b.id,
            sequence_number=1,
            status="completed",
            client_request_id=shared_request_id,
        )
    )
    ga_session.add(same_other_conv)
    ga_session.flush()

    # Multiple assistant rows with NULL client_request_id must succeed.
    ga_session.add_all(
        [
            GeneralMessage(**_assistant_message_kwargs(conv_a.id, sequence_number=3)),
            GeneralMessage(**_assistant_message_kwargs(conv_a.id, sequence_number=4)),
        ]
    )
    ga_session.flush()


def test_single_pending_user_message_partial_index(ga_session):
    user = _create_user(ga_session)
    conv = _create_conversation(ga_session, user.id)

    # Multiple completed and failed user messages are allowed alongside one pending.
    ga_session.add_all(
        [
            GeneralMessage(
                **_user_message_kwargs(conv.id, sequence_number=1, status="completed")
            ),
            GeneralMessage(
                **_user_message_kwargs(conv.id, sequence_number=2, status="failed")
            ),
            GeneralMessage(
                **_user_message_kwargs(conv.id, sequence_number=3, status="pending")
            ),
        ]
    )
    ga_session.flush()

    second_pending = GeneralMessage(
        **_user_message_kwargs(conv.id, sequence_number=4, status="pending")
    )
    _assert_integrity_error(ga_session, second_pending)
