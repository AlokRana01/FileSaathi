from __future__ import annotations

from celery import Celery

from app.core.config import settings
from app.services.ingestion.pipeline import process_document_pipeline

celery_app = Celery(
    "documind",
    broker=settings.CELERY_BROKER_URL,
    backend=settings.CELERY_RESULT_BACKEND,
)
celery_app.conf.task_serializer = "json"
celery_app.conf.result_serializer = "json"
celery_app.conf.accept_content = ["json"]
celery_app.conf.task_acks_late = True
celery_app.conf.task_reject_on_worker_lost = True
celery_app.conf.task_soft_time_limit = 240
celery_app.conf.task_time_limit = 300
celery_app.conf.broker_connection_retry_on_startup = True


@celery_app.task(
    name="documind.ingest_document",
    autoretry_for=(Exception,),
    retry_backoff=True,
    retry_backoff_max=60,
    max_retries=2,
)
def ingest_document_task(document_id: str, job_id: str) -> None:
    process_document_pipeline(document_id, job_id)
