
import json
from collections.abc import Sequence
from uuid import UUID

from sqlalchemy.orm import Session

from app.ai.generation.base import GenerationProvider
from app.ai.generation.prompts import build_rag_prompt
from app.ai.generation.schemas import (
    AnswerCitation,
    AnswerClaim,
    GeneratedRAGAnswer,
    RAGAnswer,
)
from app.services.rag_retrieval_service import RAGRetrievalService


class RAGAnswerService:
    """Generate evidence-grounded answers using retrieved documents."""

    def __init__(
        self,
        retrieval_service: RAGRetrievalService,
        generation_provider: GenerationProvider,
    ) -> None:
        self.retrieval_service = retrieval_service
        self.generation_provider = generation_provider

    def answer_question(
        self,
        db: Session,
        startup_id: UUID,
        question: str,
        top_k: int = 5,
        conversation_history: Sequence[dict] | None = None,
    ) -> RAGAnswer:
        """Retrieve evidence, generate an answer, and attach citations."""

        # Step 1: Retrieve relevant document chunks.
        evidence = self.retrieval_service.retrieve_relevant_chunks(
            db=db,
            startup_id=startup_id,
            question=question,
            top_k=top_k,
        )

        # Close the implicit read transaction before any external generation call.
        db.rollback()

        # Step 2: Abstain if no evidence was retrieved.
        if not evidence:
            return RAGAnswer(
                insufficient_evidence=True,
                claims=[],
                citations=[],
                abstention_reason=(
                    "No relevant document evidence was found for this question."
                ),
            )

        # Step 3: Build the prompt using the retrieved evidence.
        prompt = build_rag_prompt(
            question=question,
            evidence=evidence,
            conversation_history=conversation_history,
        )

        # Step 4: Generate a response.
        generated_text = self.generation_provider.generate_text(prompt)

        if not isinstance(generated_text, str) or not generated_text.strip():
            raise ValueError("Generation provider returned an invalid response.")

        # Step 5: Parse and validate the model-generated JSON.
        try:
            generated_data = json.loads(generated_text)
        except json.JSONDecodeError as exc:
            raise ValueError(
                "Generation provider returned invalid JSON."
            ) from exc

        generated_answer = GeneratedRAGAnswer.model_validate(
            generated_data
        )

        # Step 6: Return an abstention without citations when required.
        if generated_answer.insufficient_evidence:
            return RAGAnswer(
                insufficient_evidence=True,
                claims=[],
                citations=[],
                abstention_reason=generated_answer.abstention_reason,
            )

        # Step 7: Map temporary citation IDs to retrieved chunks.
        citation_mapping = {
            f"C{index}": chunk
            for index, chunk in enumerate(evidence, start=1)
        }

        used_citation_ids = {
            citation_id
            for claim in generated_answer.claims
            for citation_id in claim.citation_ids
        }

        unknown_citation_ids = used_citation_ids - set(citation_mapping)

        if unknown_citation_ids:
            raise ValueError(
                f"Generated answer contains unknown citation IDs: "
                f"{unknown_citation_ids}"
            )

        # Step 8: Construct citation metadata from retrieved evidence.
        citations = [
            AnswerCitation(
                citation_id=citation_id,
                chunk_id=citation_mapping[citation_id]["chunk_id"],
                document_id=citation_mapping[citation_id]["document_id"],
                filename=citation_mapping[citation_id]["filename"],
                page_number=citation_mapping[citation_id].get("page_number"),
                source_location=citation_mapping[citation_id].get(
                    "source_location"
                ),
            )
            for citation_id in sorted(
                used_citation_ids,
                key=lambda value: int(value[1:]),
            )
        ]

        # Step 9: Convert generated claims into final answer claims.
        claims = [
            AnswerClaim(
                text=claim.text,
                citation_ids=claim.citation_ids,
            )
            for claim in generated_answer.claims
        ]

        # Step 10: Return the validated final answer.
        return RAGAnswer(
            insufficient_evidence=False,
            claims=claims,
            citations=citations,
            abstention_reason=None,
        )
