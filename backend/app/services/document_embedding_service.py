
from uuid import UUID

from sqlalchemy.orm import Session

from app.ai.embeddings.service import EmbeddingService
from app.db.models.document_chunk import DocumentChunk
from app.services.document_processing_lease import (
    lock_and_validate_document_lease,
)


class DocumentEmbeddingService:
    """Generate and persist embeddings for a document's unembedded chunks."""

    def __init__(self, embedding_service: EmbeddingService) -> None:
        self.embedding_service = embedding_service

    def embed_document_chunks(
        self,
        db: Session,
        document_id: UUID,
        claim_token: UUID,
    ) -> int:
        """Generate and persist embeddings only while owning the lease."""

        chunks = (
            db.query(DocumentChunk)
            .filter(
                DocumentChunk.document_id == document_id,
                DocumentChunk.embedding.is_(None),
            )
            .order_by(DocumentChunk.chunk_index.asc())
            .all()
        )

        if not chunks:
            return 0

        try:
            # Generate vectors before acquiring the document row lock.
            vectors = self.embedding_service.embed_texts(
                [chunk.content for chunk in chunks]
            )

            if len(vectors) != len(chunks):
                raise ValueError(
                    "Embedding service returned a different number of vectors "
                    "than requested chunks."
                )

            # Validate ownership immediately before modifying database records.
            lock_and_validate_document_lease(
                db=db,
                document_id=document_id,
                claim_token=claim_token,
            )

            for chunk, vector in zip(chunks, vectors, strict=True):
                chunk.embedding = vector

            db.commit()
            return len(chunks)

        except Exception:
            db.rollback()
            raise
