import pytest
from pydantic import ValidationError

from app.core.config import Settings, settings


def test_embedding_configuration():
    assert settings.embedding_provider == "gemini"
    assert settings.embedding_model == "gemini-embedding-2"
    assert settings.embedding_dimension == 768


def test_generation_and_conversation_lease_defaults():
    assert settings.generation_timeout_seconds == 60
    assert settings.conversation_turn_lease_seconds == 120


@pytest.mark.parametrize("bad_value", [0, -1])
def test_settings_rejects_non_positive_generation_and_turn_lease(bad_value):
    with pytest.raises(ValidationError):
        Settings(
            database_url="postgresql+psycopg://u:p@localhost:5432/db",
            jwt_secret_key="secret",
            generation_timeout_seconds=bad_value,
        )

    with pytest.raises(ValidationError):
        Settings(
            database_url="postgresql+psycopg://u:p@localhost:5432/db",
            jwt_secret_key="secret",
            conversation_turn_lease_seconds=bad_value,
        )


def test_settings_accepts_exact_minimum_turn_lease_boundary():
    cfg = Settings(
        database_url="postgresql+psycopg://u:p@localhost:5432/db",
        jwt_secret_key="secret",
        embedding_timeout_seconds=30,
        generation_timeout_seconds=60,
        conversation_turn_lease_seconds=120,
    )
    assert cfg.conversation_turn_lease_seconds == 120


def test_settings_rejects_turn_lease_below_safety_margin():
    with pytest.raises(ValidationError, match="conversation_turn_lease_seconds"):
        Settings(
            database_url="postgresql+psycopg://u:p@localhost:5432/db",
            jwt_secret_key="secret",
            embedding_timeout_seconds=30,
            generation_timeout_seconds=60,
            conversation_turn_lease_seconds=119,
        )


def test_settings_preserves_document_processing_lease_validation():
    with pytest.raises(ValidationError, match="document_processing_lease_seconds"):
        Settings(
            database_url="postgresql+psycopg://u:p@localhost:5432/db",
            jwt_secret_key="secret",
            document_processing_lease_seconds=900,
            embedding_timeout_seconds=900,
            generation_timeout_seconds=60,
            conversation_turn_lease_seconds=1000,
        )
