
from uuid import UUID

from sqlalchemy.orm import Session

from app.ai.embeddings.service import EmbeddingService
from app.services.document_retrieval_service import DocumentRetrievalService


class RAGRetrievalService:
    """Orchestrate query embedding and document evidence retrieval."""

    def __init__(
        self,
        embedding_service: EmbeddingService,
        retrieval_service: DocumentRetrievalService,
    ) -> None:
        self.embedding_service = embedding_service
        self.retrieval_service = retrieval_service

    def retrieve_relevant_chunks(
        self,
        db: Session,
        startup_id: UUID,
        question: str,
        top_k: int = 5,
    ) -> list[dict]:
        """Generate a query embedding and retrieve relevant document chunks."""

        # Validate the question before calling the embedding provider.
        if not isinstance(question, str):
            raise TypeError("Question must be a string.")

        if not question.strip():
            raise ValueError("Question cannot be empty.")

        # Validate top_k before making an embedding API call.
        if isinstance(top_k, bool) or not isinstance(top_k, int):
            raise TypeError("top_k must be an integer.")

        if top_k <= 0:
            raise ValueError("top_k must be greater than zero.")

        # Generate the embedding for the user's question.
        embeddings = self.embedding_service.embed_texts(
            [question.strip()]
        )

        query_embedding = embeddings[0]

        # Retrieve relevant evidence using the existing retrieval service.
        results = self.retrieval_service.retrieve_relevant_chunks(
            db=db,
            startup_id=startup_id,
            query_embedding=query_embedding,
            top_k=top_k,
        )

        return results
