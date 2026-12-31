
from pathlib import Path

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parents[2]
ENV_FILE = BASE_DIR / ".env"


class Settings(BaseSettings):
    app_name: str = "VentureLens API"
    app_version: str = "0.1.0"
    environment: str = "development"
    debug: bool = True

    database_url: str

    # Authentication and JWT configuration
    jwt_secret_key: SecretStr
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = Field(
        default=30,
        gt=0,
    )

    # Embedding configuration
    embedding_provider: str = "gemini"
    embedding_model: str = "gemini-embedding-2"
    embedding_dimension: int = 768
    embedding_timeout_seconds: int = Field(
        default=30,
        gt=0,
    )
    generation_model: str = "gemini-2.5-flash"
    generation_timeout_seconds: int = Field(
        default=60,
        gt=0,
    )
    conversation_turn_lease_seconds: int = Field(
        default=120,
        gt=0,
    )

    # General Assistant configuration
    general_assistant_max_output_tokens: int = Field(
        default=2048,
        gt=0,
        le=8192,
    )
    general_assistant_turn_lease_seconds: int = Field(
        default=120,
        gt=0,
    )
    general_assistant_rate_limit_per_minute: int = Field(
        default=20,
        gt=0,
    )
    general_assistant_daily_quota: int = Field(
        default=100,
        gt=0,
    )
    general_assistant_max_concurrent_turns: int = Field(
        default=3,
        gt=0,
    )
    general_assistant_redis_url: str | None = None

    # Gemini API configuration
    gemini_api_key: str | None = None

    # Document storage configuration
    document_storage_dir: Path = BASE_DIR / "storage"
    max_upload_size_bytes: int = Field(
        default=25 * 1024 * 1024,
        gt=0,
    )

    # Document chunking configuration
    document_chunk_size_chars: int = Field(
        default=1200,
        gt=0,
    )
    # Document processing lease configuration
    document_processing_lease_seconds: int = Field(
        default=900,
        gt=0,
    )



    document_chunk_overlap_chars: int = Field(
        default=200,
        ge=0,
    )

    # Celery and Redis configuration
    celery_broker_url: str = "redis://localhost:6379/0"
    celery_result_backend: str = "redis://localhost:6379/1"

    @model_validator(mode="after")
    def validate_embedding_timeout_against_lease(self):
        if (
            self.embedding_timeout_seconds
            >= self.document_processing_lease_seconds
        ):
            raise ValueError(
                "embedding_timeout_seconds must be smaller than "
                "document_processing_lease_seconds."
            )

        minimum_turn_lease = (
            self.embedding_timeout_seconds
            + self.generation_timeout_seconds
            + 30
        )
        if self.conversation_turn_lease_seconds < minimum_turn_lease:
            raise ValueError(
                "conversation_turn_lease_seconds must be at least "
                "embedding_timeout_seconds + generation_timeout_seconds + 30 "
                f"({minimum_turn_lease} seconds)."
            )

        minimum_general_lease = self.generation_timeout_seconds + 30
        if self.general_assistant_turn_lease_seconds < minimum_general_lease:
            raise ValueError(
                "general_assistant_turn_lease_seconds must be at least "
                "generation_timeout_seconds + 30 "
                f"({minimum_general_lease} seconds)."
            )
        return self

    model_config = SettingsConfigDict(
        env_file=ENV_FILE,
        env_file_encoding="utf-8",
        case_sensitive=False,
    )


settings = Settings()
