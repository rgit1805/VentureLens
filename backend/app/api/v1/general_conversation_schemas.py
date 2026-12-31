from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

DEFAULT_GENERAL_CONVERSATION_TITLE = "New conversation"
MAX_GENERAL_MESSAGE_CHARS = 4000
MAX_GENERAL_TITLE_CHARS = 255


class GeneralConversationCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(default=None, max_length=MAX_GENERAL_TITLE_CHARS)

    @field_validator("title")
    @classmethod
    def normalize_title(cls, value: str | None) -> str | None:
        if value is None:
            return None
        trimmed = " ".join(value.split())
        return trimmed or None


class GeneralConversationUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1, max_length=MAX_GENERAL_TITLE_CHARS)

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str) -> str:
        trimmed = " ".join(value.split())
        if not trimmed:
            raise ValueError("Conversation title cannot be empty.")
        return trimmed


class GeneralConversationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    title: str
    created_at: datetime
    updated_at: datetime
    message_count: int = 0
    has_active_turn: bool = False
    has_expired_turn: bool = False


class GeneralConversationListResponse(BaseModel):
    items: list[GeneralConversationResponse]
    total: int
    limit: int
    offset: int


class GeneralMessageResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    conversation_id: UUID
    sequence_number: int
    role: Literal["user", "assistant"]
    status: Literal["pending", "completed", "failed"]
    content: str
    error_message: str | None = None
    model_name: str | None = None
    created_at: datetime


class GeneralConversationDetailResponse(BaseModel):
    conversation: GeneralConversationResponse
    messages: list[GeneralMessageResponse]
    total_messages: int
    limit: int
    offset: int
    order: Literal["asc", "desc"]


class GeneralMessageCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    content: str = Field(min_length=1, max_length=MAX_GENERAL_MESSAGE_CHARS)
    client_request_id: UUID

    @field_validator("content")
    @classmethod
    def validate_content(cls, value: str) -> str:
        trimmed = value.strip()
        if not trimmed:
            raise ValueError("Message content cannot be empty.")
        return trimmed


class GeneralConversationTurnResponse(BaseModel):
    conversation: GeneralConversationResponse
    user_message: GeneralMessageResponse
    assistant_message: GeneralMessageResponse | None = None
