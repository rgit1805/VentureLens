
import math
from uuid import UUID

from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.models.document import Document
from app.db.models.document_chunk import DocumentChunk


class DocumentRetrievalService:
    """Retrieve relevant document chunks for a startup using vector similarity."""

    def retrieve_relevant_chunks(
        self,
        db: Session,
        startup_id: UUID,
        query_embedding: list[float],
        top_k: int = 5,
    ) -> list[dict]:
        """Retrieve the most relevant completed-document chunks."""

        if not isinstance(query_embedding, list):
            raise TypeError("Query embedding must be a list.")

        if len(query_embedding) != settings.embedding_dimension:
            raise ValueError(
                f"Query embedding must contain exactly "
                f"{settings.embedding_dimension} dimensions."
            )

        if not all(
            isinstance(value, (int, float))
            and not isinstance(value, bool)
            for value in query_embedding
        ):
            raise ValueError("Query embedding must contain numeric values.")

        if not all(math.isfinite(value) for value in query_embedding):
            raise ValueError("Query embedding values must be finite.")

        if isinstance(top_k, bool) or not isinstance(top_k, int):
            raise TypeError("top_k must be an integer.")

        if top_k <= 0:
            raise ValueError("top_k must be greater than zero.")

        distance = DocumentChunk.embedding.cosine_distance(
            query_embedding
        ).label("distance")

        results = (
            db.query(
                DocumentChunk,
                Document.filename,
                distance,
            )
            .join(
                Document,
                DocumentChunk.document_id == Document.id,
            )
            .filter(
                Document.startup_id == startup_id,
                Document.processing_status == "completed",
                DocumentChunk.embedding.is_not(None),
            )
            .order_by(distance.asc())
            .limit(top_k)
            .all()
        )

        return [
            {
                "chunk_id": chunk.id,
                "document_id": chunk.document_id,
                "filename": filename,
                "content": chunk.content,
                "chunk_index": chunk.chunk_index,
                "page_number": chunk.page_number,
                "source_location": chunk.source_location,
                "distance": float(distance_value),
            }
            for chunk, filename, distance_value in results
        ]
