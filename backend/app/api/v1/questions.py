
import logging
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user
from app.api.v1.question_schemas import QuestionRequest
from app.api.v1.startups import get_owned_startup
from app.ai.embeddings.gemini import GeminiEmbeddingProvider
from app.ai.embeddings.service import EmbeddingService
from app.ai.generation.gemini import GeminiGenerationProvider
from app.ai.generation.schemas import RAGAnswer
from app.db.models.user import User
from app.db.session import get_db
from app.services.document_retrieval_service import DocumentRetrievalService
from app.services.rag_answer_service import RAGAnswerService
from app.services.rag_retrieval_service import RAGRetrievalService


logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/startups/{startup_id}/questions",
    tags=["Questions"],
)


def get_rag_answer_service() -> RAGAnswerService:
    """Build the production RAG question-answering pipeline."""

    embedding_service = EmbeddingService(
        provider=GeminiEmbeddingProvider()
    )

    rag_retrieval_service = RAGRetrievalService(
        embedding_service=embedding_service,
        retrieval_service=DocumentRetrievalService(),
    )

    return RAGAnswerService(
        retrieval_service=rag_retrieval_service,
        generation_provider=GeminiGenerationProvider(),
    )


@router.post(
    "",
    response_model=RAGAnswer,
    status_code=status.HTTP_200_OK,
)
def ask_question(
    startup_id: UUID,
    request: QuestionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> RAGAnswer:

    # Authorization must happen before AI provider construction.
    startup = get_owned_startup(
        startup_id=startup_id,
        current_user=current_user,
        db=db,
    )

    try:
        answer_service = get_rag_answer_service()

        return answer_service.answer_question(
            db=db,
            startup_id=startup.id,
            question=request.question,
            top_k=5,
        )

    except Exception:
        logger.exception(
            "Question answering failed for startup %s",
            startup.id,
        )

        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Question answering is temporarily unavailable.",
        )
