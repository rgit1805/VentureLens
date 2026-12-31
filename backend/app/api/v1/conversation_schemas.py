from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.ai.generation.schemas import AnswerClaim

DEFAULT_CONVERSATION_TITLE = "New conversation"


class ConversationCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(default=None, max_length=255)

    @field_validator("title")
    @classmethod
    def normalize_title(cls, value: str | None) -> str | None:
        if value is None:
            return None
        trimmed = " ".join(value.split())
        return trimmed or None


class ConversationUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1, max_length=255)

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str) -> str:
        trimmed = " ".join(value.split())
        if not trimmed:
            raise ValueError("Conversation title cannot be empty.")
        return trimmed


class ConversationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    startup_id: UUID
    title: str
    created_at: datetime
    updated_at: datetime
    message_count: int = 0
    has_active_turn: bool = False
    has_expired_turn: bool = False


class ConversationListResponse(BaseModel):
    items: list[ConversationResponse]
    total: int
    limit: int
    offset: int


class MessageCitationResponse(BaseModel):
    citation_id: str
    chunk_id: UUID
    document_id: UUID
    filename: str
    page_number: int | None = None
    source_location: str | None = None
    source_available: bool = True


class MessageAnswerPayloadResponse(BaseModel):
    insufficient_evidence: bool
    claims: list[AnswerClaim] = Field(default_factory=list)
    citations: list[MessageCitationResponse] = Field(default_factory=list)
    abstention_reason: str | None = None


class MessageResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    conversation_id: UUID
    sequence_number: int
    role: Literal["user", "assistant"]
    status: Literal["pending", "completed", "failed"]
    content: str
    answer_payload: MessageAnswerPayloadResponse | None = None
    error_message: str | None = None
    created_at: datetime


class ConversationDetailResponse(BaseModel):
    conversation: ConversationResponse
    messages: list[MessageResponse]
    total_messages: int
    limit: int
    offset: int
    order: Literal["asc", "desc"]


class MessageCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question: str = Field(min_length=1, max_length=2000)
    client_request_id: UUID

    @field_validator("question")
    @classmethod
    def validate_question(cls, value: str) -> str:
        trimmed = value.strip()
        if not trimmed:
            raise ValueError("Question cannot be empty.")
        return trimmed


class ConversationTurnResponse(BaseModel):
    conversation: ConversationResponse
    user_message: MessageResponse
    assistant_message: MessageResponse | None = None
