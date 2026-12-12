
from google import genai

from app.ai.generation.base import GenerationProvider
from app.core.config import settings


class GeminiGenerationProvider(GenerationProvider):
    """Gemini-based implementation of the generation provider."""

    def __init__(self, client=None) -> None:
        if client is not None:
            self.client = client
            return

        if not settings.gemini_api_key:
            raise ValueError("GEMINI_API_KEY is not configured.")

        self.client = genai.Client(
            api_key=settings.gemini_api_key,
        )

    def generate_text(self, prompt: str) -> str:
        if not isinstance(prompt, str):
            raise TypeError("Prompt must be a string.")

        if not prompt.strip():
            raise ValueError("Prompt cannot be empty.")

        response = self.client.models.generate_content(
            model=settings.generation_model,
            contents=prompt,
        )

        generated_text = response.text

        if not generated_text or not generated_text.strip():
            raise ValueError("Gemini returned an empty response.")

        return generated_text.strip()
