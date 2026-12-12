from celery import Celery

from app.core.config import settings


celery_app = Celery(
    "venturelens",
    broker=settings.celery_broker_url,
    backend=settings.celery_result_backend,
    include=[
    "app.tasks.health",
    "app.tasks.document_tasks",
],
)

celery_app.conf.update(
    # Serialization
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",

    # Time configuration
    timezone="UTC",
    enable_utc=True,

    # Task execution
    task_track_started=True,
    worker_prefetch_multiplier=1,
)