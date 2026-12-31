
from types import SimpleNamespace
from unittest.mock import Mock, patch

import httpx
import pytest
from google.genai import _api_client, types

from app.ai.generation.gemini import GeminiGenerationProvider
from app.core.config import settings
from app.tasks.document_tasks import is_transient_processing_error


@pytest.fixture
def mock_client():
    return Mock()


@pytest.fixture
def provider(mock_client):
    return GeminiGenerationProvider(client=mock_client)


def test_generates_text_successfully(provider, mock_client):
    mock_client.models.generate_content.return_value = (
        SimpleNamespace(text="  Generated answer.  ")
    )

    result = provider.generate_text("Explain the startup's revenue.")

    assert result == "Generated answer."

    mock_client.models.generate_content.assert_called_once_with(
        model=settings.generation_model,
        contents="Explain the startup's revenue.",
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
        ),
    )


@pytest.mark.parametrize("prompt", ["", "   ", "\n"])
def test_rejects_empty_prompt(provider, mock_client, prompt):
    with pytest.raises(ValueError, match="Prompt cannot be empty"):
        provider.generate_text(prompt)

    mock_client.models.generate_content.assert_not_called()


@pytest.mark.parametrize("prompt", [None, 123, True, ["question"]])
def test_rejects_non_string_prompt(provider, mock_client, prompt):
    with pytest.raises(TypeError, match="Prompt must be a string"):
        provider.generate_text(prompt)

    mock_client.models.generate_content.assert_not_called()


@pytest.mark.parametrize(
    "response_text",
    [None, "", "   ", "\n"],
)
def test_rejects_empty_generation_response(
    provider,
    mock_client,
    response_text,
):
    mock_client.models.generate_content.return_value = (
        SimpleNamespace(text=response_text)
    )

    with pytest.raises(ValueError, match="Gemini returned an empty response"):
        provider.generate_text("Generate an answer.")

    mock_client.models.generate_content.assert_called_once()


def test_propagates_gemini_api_errors(provider, mock_client):
    mock_client.models.generate_content.side_effect = RuntimeError(
        "Gemini API unavailable"
    )

    with pytest.raises(RuntimeError, match="Gemini API unavailable"):
        provider.generate_text("Generate an answer.")

    mock_client.models.generate_content.assert_called_once()


def test_generation_provider_configures_default_timeout_and_single_attempt():
    with (
        patch("app.ai.generation.gemini.settings.gemini_api_key", "test-key"),
        patch(
            "app.ai.generation.gemini.settings.generation_timeout_seconds",
            60,
        ),
        patch("app.ai.generation.gemini.genai.Client") as client_cls,
    ):
        GeminiGenerationProvider()

    client_cls.assert_called_once()
    kwargs = client_cls.call_args.kwargs
    assert kwargs["api_key"] == "test-key"
    assert kwargs["http_options"].timeout == 60_000
    assert kwargs["http_options"].retry_options.attempts == 1

    retry_kwargs = _api_client.retry_args(kwargs["http_options"].retry_options)
    assert retry_kwargs["stop"].max_attempt_number == 1
    assert retry_kwargs["reraise"] is True


def test_generation_provider_configures_custom_timeout():
    with (
        patch("app.ai.generation.gemini.settings.gemini_api_key", "test-key"),
        patch("app.ai.generation.gemini.genai.Client") as client_cls,
    ):
        GeminiGenerationProvider(timeout_seconds=25)

    assert client_cls.call_args.kwargs["http_options"].timeout == 25_000


@pytest.mark.parametrize("bad_timeout", [0, -10, True, "60", 12.5])
def test_generation_provider_rejects_invalid_timeout(bad_timeout):
    with patch("app.ai.generation.gemini.settings.gemini_api_key", "test-key"):
        with pytest.raises(ValueError, match="positive integer"):
            GeminiGenerationProvider(timeout_seconds=bad_timeout)


def test_generation_timeout_exception_propagates_and_is_transient(
    provider,
    mock_client,
):
    timeout_error = httpx.ReadTimeout("generation timed out")
    mock_client.models.generate_content.side_effect = timeout_error

    with pytest.raises(httpx.ReadTimeout) as exc_info:
        provider.generate_text("Generate an answer.")

    assert exc_info.value is timeout_error
    assert is_transient_processing_error(exc_info.value) is True
