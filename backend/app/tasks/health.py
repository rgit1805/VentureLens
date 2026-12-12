from app.core.celery_app import celery_app


@celery_app.task(
    name="app.tasks.health.check_celery",
)
def check_celery():
    return {
        "status": "ok",
        "service": "venturelens-celery",
        "message": "Background task executed successfully.",
    }