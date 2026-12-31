from types import SimpleNamespace
from unittest.mock import Mock, patch

import httpx
import pytest
from google.genai import _api_client
from google.genai.errors import APIError
from pydantic import ValidationError

from app.ai.embeddings.gemini import GeminiEmbeddingProvider
from app.core.config import Settings, settings
from app.tasks.document_tasks import is_transient_processing_error


def test_gemini_provider_returns_embedding():
    fake_vector = [0.1] * 768

    client = Mock()
    client.models.embed_content.return_value = SimpleNamespace(
        embeddings=[
            SimpleNamespace(
                values=fake_vector,
            )
        ]
    )

    provider = GeminiEmbeddingProvider()
    provider.client = client

    result = provider.embed_text(
        "VentureLens evaluates startup financial health."
    )

    assert result == fake_vector
    assert len(result) == 768

    client.models.embed_content.assert_called_once()


def test_gemini_provider_rejects_empty_text():
    provider = GeminiEmbeddingProvider.__new__(
        GeminiEmbeddingProvider
    )

    with pytest.raises(ValueError, match="Text cannot be empty"):
        provider.embed_text("   ")


def test_gemini_provider_rejects_wrong_dimension():
    fake_vector = [0.1] * 100

    client = Mock()
    client.models.embed_content.return_value = SimpleNamespace(
        embeddings=[
            SimpleNamespace(
                values=fake_vector,
            )
        ]
    )

    provider = GeminiEmbeddingProvider()
    provider.client = client

    with pytest.raises(ValueError, match="Unexpected embedding dimension"):
        provider.embed_text("Test startup information.")


def test_gemini_provider_configures_default_timeout_ms():
    with (
        patch("app.ai.embeddings.gemini.settings.gemini_api_key", "test-key"),
        patch(
            "app.ai.embeddings.gemini.settings.embedding_timeout_seconds",
            30,
        ),
        patch("app.ai.embeddings.gemini.genai.Client") as client_cls,
    ):
        GeminiEmbeddingProvider()

    client_cls.assert_called_once()
    kwargs = client_cls.call_args.kwargs
    assert kwargs["api_key"] == "test-key"
    assert kwargs["http_options"].timeout == 30_000
    assert kwargs["http_options"].retry_options.attempts == 1

    retry_kwargs = _api_client.retry_args(kwargs["http_options"].retry_options)
    assert retry_kwargs["stop"].max_attempt_number == 1
    assert retry_kwargs["reraise"] is True


def test_gemini_provider_configures_custom_timeout_ms():
    with (
        patch("app.ai.embeddings.gemini.settings.gemini_api_key", "test-key"),
        patch("app.ai.embeddings.gemini.genai.Client") as client_cls,
    ):
        GeminiEmbeddingProvider(timeout_seconds=15)

    kwargs = client_cls.call_args.kwargs
    assert kwargs["http_options"].timeout == 15_000


@pytest.mark.parametrize("bad_timeout", [0, -5, True, "30", 12.5])
def test_gemini_provider_rejects_invalid_timeout(bad_timeout):
    with patch("app.ai.embeddings.gemini.settings.gemini_api_key", "test-key"):
        with pytest.raises(ValueError, match="positive integer"):
            GeminiEmbeddingProvider(timeout_seconds=bad_timeout)


@pytest.mark.parametrize("bad_timeout", [0, -1])
def test_settings_rejects_non_positive_embedding_timeout(bad_timeout):
    with pytest.raises(ValidationError):
        Settings(
            database_url="postgresql+psycopg://u:p@localhost:5432/db",
            jwt_secret_key="secret",
            embedding_timeout_seconds=bad_timeout,
        )


def test_settings_default_embedding_timeout_below_processing_lease():
    default_timeout = settings.embedding_timeout_seconds
    assert default_timeout == 30
    assert default_timeout < settings.document_processing_lease_seconds


def test_timeout_exception_propagates_and_is_transient():
    timeout_error = httpx.ReadTimeout("request timed out")
    client = Mock()
    client.models.embed_content.side_effect = timeout_error

    provider = GeminiEmbeddingProvider(client=client)

    with pytest.raises(httpx.ReadTimeout) as exc_info:
        provider.embed_text("Test startup information.")

    assert exc_info.value is timeout_error
    assert is_transient_processing_error(exc_info.value) is True


@pytest.mark.parametrize("status_code", [429, 503])
def test_transient_api_error_propagates_to_classifier(status_code):
    api_error = APIError(status_code, {"error": {"message": "transient"}})
    client = Mock()
    client.models.embed_content.side_effect = api_error

    provider = GeminiEmbeddingProvider(client=client)

    with pytest.raises(APIError) as exc_info:
        provider.embed_text("Test startup information.")

    assert exc_info.value is api_error
    assert is_transient_processing_error(exc_info.value) is True


@pytest.mark.parametrize("timeout_seconds", [900, 1200])
def test_settings_rejects_embedding_timeout_not_below_lease(timeout_seconds):
    with pytest.raises(ValidationError, match="document_processing_lease_seconds"):
        Settings(
            database_url="postgresql+psycopg://u:p@localhost:5432/db",
            jwt_secret_key="secret",
            document_processing_lease_seconds=900,
            embedding_timeout_seconds=timeout_seconds,
        )