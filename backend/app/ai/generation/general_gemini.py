from dataclasses import dataclass

from google import genai
from google.genai import types

from app.core.config import settings


@dataclass(frozen=True)
class GeneralGenerationResult:
    """Natural-language generation result paired with the model used."""

    text: str
    model_name: str


class GeneralGenerationError(Exception):
    """Raised when General Assistant text generation cannot complete safely."""


class GeneralGeminiGenerationProvider:
    """Plain-text Gemini generation provider for General Assistant.

    Deliberately independent of Research Assistant's JSON-mode provider so
    structured RAG generation behavior remains untouched.
    """

    def __init__(
        self,
        client=None,
        model_name: str | None = None,
        timeout_seconds: int | None = None,
        max_output_tokens: int | None = None,
    ) -> None:
        self.model_name = model_name or settings.generation_model
        resolved_max_tokens = (
            settings.general_assistant_max_output_tokens
            if max_output_tokens is None
            else max_output_tokens
        )
        if (
            isinstance(resolved_max_tokens, bool)
            or not isinstance(resolved_max_tokens, int)
            or resolved_max_tokens <= 0
        ):
            raise ValueError("max_output_tokens must be a positive integer.")
        self.max_output_tokens = resolved_max_tokens

        if client is not None:
            self.client = client
            return

        if not settings.gemini_api_key:
            raise ValueError("GEMINI_API_KEY is not configured.")

        resolved_timeout = (
            settings.generation_timeout_seconds
            if timeout_seconds is None
            else timeout_seconds
        )
        if (
            isinstance(resolved_timeout, bool)
            or not isinstance(resolved_timeout, int)
            or resolved_timeout <= 0
        ):
            raise ValueError(
                "Generation timeout must be a positive integer (seconds)."
            )

        self.client = genai.Client(
            api_key=settings.gemini_api_key,
            http_options=types.HttpOptions(
                timeout=resolved_timeout * 1000,
                retry_options=types.HttpRetryOptions(attempts=1),
            ),
        )

    def generate(self, prompt: str) -> GeneralGenerationResult:
        if not isinstance(prompt, str):
            raise TypeError("Prompt must be a string.")

        if not prompt.strip():
            raise ValueError("Prompt cannot be empty.")

        response = self.client.models.generate_content(
            model=self.model_name,
            contents=prompt,
            config=types.GenerateContentConfig(
                max_output_tokens=self.max_output_tokens,
            ),
        )

        # Accessing response.text on a blocked or malformed candidate can raise
        # ValueError in google-genai. Treat that as a safe generation failure.
        try:
            generated_text = response.text
        except Exception as exc:
            raise GeneralGenerationError(
                "Response was blocked or unavailable."
            ) from exc

        if not isinstance(generated_text, str) or not generated_text.strip():
            raise GeneralGenerationError("Model returned an empty response.")

        return GeneralGenerationResult(
            text=generated_text.strip(),
            model_name=self.model_name,
        )
