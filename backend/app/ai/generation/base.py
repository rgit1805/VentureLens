
from abc import ABC, abstractmethod


class GenerationProvider(ABC):
    """Abstract interface for text generation providers."""

    @abstractmethod
    def generate_text(self, prompt: str) -> str:
        """
        Generate text from a prompt.

        Args:
            prompt: The complete prompt provided to the language model.

        Returns:
            Generated text as a string.

        Raises:
            NotImplementedError: If the method is not implemented
                by a concrete provider.
        """
        raise NotImplementedError
