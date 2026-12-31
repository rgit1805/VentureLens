from fastapi import APIRouter

from app.api.v1.auth import router as auth_router
from app.api.v1.conversations import router as conversations_router
from app.api.v1.general_conversations import (
    router as general_conversations_router,
)
from app.api.v1.health import router as health_router
from app.api.v1.startups import router as startups_router
from app.api.v1.documents import router as documents_router
from app.api.v1.questions import router as questions_router

api_router = APIRouter()

api_router.include_router(health_router)
api_router.include_router(auth_router)
api_router.include_router(startups_router)
api_router.include_router(documents_router)
api_router.include_router(questions_router)
api_router.include_router(conversations_router)
api_router.include_router(general_conversations_router)
