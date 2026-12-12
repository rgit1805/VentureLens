
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class AnswerCitation(BaseModel):
    """Reference to an actual retrieved document chunk."""

    model_config = ConfigDict(extra="forbid")

    citation_id: str = Field(pattern=r"^C[1-9]\d*$")
    chunk_id: UUID
    document_id: UUID
    filename: str = Field(min_length=1)
    page_number: int | None = Field(default=None, ge=1)
    source_location: str | None = None


class AnswerClaim(BaseModel):
    """An individual statement supported by retrieved evidence."""

    model_config = ConfigDict(extra="forbid")

    text: str = Field(min_length=1)
    citation_ids: list[str] = Field(min_length=1)

    @field_validator("text")
    @classmethod
    def validate_text(cls, value: str) -> str:
        value = value.strip()

        if not value:
            raise ValueError("Claim text cannot be empty.")

        return value

    @field_validator("citation_ids")
    @classmethod
    def validate_citation_ids(cls, value: list[str]) -> list[str]:
        if len(value) != len(set(value)):
            raise ValueError("Duplicate citation IDs are not allowed.")

        return value


class RAGAnswer(BaseModel):
    """Structured response produced by the RAG answer service."""

    model_config = ConfigDict(extra="forbid")

    insufficient_evidence: bool
    claims: list[AnswerClaim] = Field(default_factory=list)
    citations: list[AnswerCitation] = Field(default_factory=list)
    abstention_reason: str | None = None

    @model_validator(mode="after")
    def validate_evidence_references(self):
        citation_ids = [
            citation.citation_id for citation in self.citations
        ]

        if len(citation_ids) != len(set(citation_ids)):
            raise ValueError("Duplicate citation IDs are not allowed.")

        available_ids = set(citation_ids)

        for claim in self.claims:
            unknown_ids = set(claim.citation_ids) - available_ids

            if unknown_ids:
                raise ValueError(
                    f"Claim references unknown citations: {unknown_ids}"
                )

        if self.insufficient_evidence:
            if self.claims or self.citations:
                raise ValueError(
                    "An insufficient-evidence response cannot contain claims or citations."
                )

        else:
            if not self.claims or not self.citations:
                raise ValueError(
                    "A supported response must contain claims and citations."
                )

        return self


class GeneratedClaim(BaseModel):
    """A claim proposed by the language model."""

    model_config = ConfigDict(extra="forbid")

    text: str = Field(min_length=1)
    citation_ids: list[str] = Field(min_length=1)

    @field_validator("text")
    @classmethod
    def validate_text(cls, value: str) -> str:
        value = value.strip()

        if not value:
            raise ValueError("Claim text cannot be empty.")

        return value

    @field_validator("citation_ids")
    @classmethod
    def validate_citation_ids(cls, value: list[str]) -> list[str]:
        if len(value) != len(set(value)):
            raise ValueError("Duplicate citation IDs are not allowed.")

        return value

class GeneratedRAGAnswer(BaseModel):
    """Structured output expected from the language model."""

    model_config = ConfigDict(extra="forbid")

    insufficient_evidence: bool
    claims: list[GeneratedClaim] = Field(default_factory=list)
    abstention_reason: str | None = None

    @model_validator(mode="after")
    def validate_response(self):
        if self.insufficient_evidence and self.claims:
            raise ValueError(
                "An insufficient-evidence response cannot contain claims."
            )

        if not self.insufficient_evidence and not self.claims:
            raise ValueError(
                "A supported response must contain claims."
            )

        return self