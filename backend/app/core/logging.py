from __future__ import annotations

import contextvars
import logging
import re
from logging.handlers import RotatingFileHandler
from typing import Iterable

from app.core.config import settings


request_id_ctx: contextvars.ContextVar[str] = contextvars.ContextVar("request_id", default="-")
job_id_ctx: contextvars.ContextVar[str] = contextvars.ContextVar("job_id", default="-")

_KEY_PATTERN = re.compile(
    r"(sk-[A-Za-z0-9_\-]{10,}|AIza[A-Za-z0-9_\-]{15,}|gsk_[A-Za-z0-9_\-]{10,}|nvapi-[A-Za-z0-9_\-]{10,}|sk-ant-[A-Za-z0-9_\-]{10,}|(?<=[?&]key=)[A-Za-z0-9_\-]{8,}|eyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,})"
)


class RequestContextFilter(logging.Filter):
    """Attaches request_id and job_id contextvars to every log record."""

    def filter(self, record: logging.LogRecord) -> bool:
        record.request_id = request_id_ctx.get()
        record.job_id = job_id_ctx.get()
        return True


class SecretRedactionFilter(logging.Filter):
    """Prevents API keys, JWTs, and secrets from ever appearing in application logs."""

    def __init__(self, secrets: Iterable[str] | None = None) -> None:
        super().__init__()
        self._secrets = [s for s in (secrets or []) if s]

    def filter(self, record: logging.LogRecord) -> bool:
        msg = record.getMessage()
        redacted = _KEY_PATTERN.sub("[REDACTED_KEY]", msg)
        for secret in self._secrets:
            if secret in redacted:
                redacted = redacted.replace(secret, "[REDACTED]")
        record.msg = redacted
        record.args = ()
        return True


def configure_logging() -> logging.Logger:
    logger = logging.getLogger("documind")
    if logger.handlers:
        return logger

    level = logging.DEBUG if settings.DEBUG else logging.INFO
    logger.setLevel(level)

    formatter = logging.Formatter(
        "%(asctime)s | %(levelname)-8s | req=%(request_id)s | job=%(job_id)s | %(name)s | %(message)s"
    )
    ctx_filter = RequestContextFilter()
    secret_filter = SecretRedactionFilter(settings.configured_secrets())

    stream_handler = logging.StreamHandler()
    stream_handler.setFormatter(formatter)
    stream_handler.addFilter(ctx_filter)
    stream_handler.addFilter(secret_filter)
    logger.addHandler(stream_handler)

    try:
        log_path = settings.resolved_data_dir / "logs" / "knowvia.log"
        file_handler = RotatingFileHandler(
            log_path, maxBytes=5 * 1024 * 1024, backupCount=3, encoding="utf-8"
        )
        file_handler.setFormatter(formatter)
        file_handler.addFilter(ctx_filter)
        file_handler.addFilter(secret_filter)
        logger.addHandler(file_handler)
    except Exception:
        pass

    logger.propagate = False
    return logger


logger = configure_logging()
