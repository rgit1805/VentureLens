from google import genai
from google.genai import types

from app.ai.generation.base import GenerationProvider
from app.core.config import settings


class GeminiGenerationProvider(GenerationProvider):
    """Gemini-based implementation of the generation provider."""

    def __init__(
        self,
        client=None,
        timeout_seconds: int | None = None,
    ) -> None:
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

    def generate_text(self, prompt: str) -> str:
        if not isinstance(prompt, str):
            raise TypeError("Prompt must be a string.")

        if not prompt.strip():
            raise ValueError("Prompt cannot be empty.")

        response = self.client.models.generate_content(
            model=settings.generation_model,
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
            ),
        )

        generated_text = response.text

        if not generated_text or not generated_text.strip():
            raise ValueError("Gemini returned an empty response.")

        return generated_text.strip()
