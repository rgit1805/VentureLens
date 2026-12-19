
from types import SimpleNamespace
from unittest.mock import Mock

import pytest

from app.ai.generation.gemini import GeminiGenerationProvider
from app.core.config import settings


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
