from __future__ import annotations

import re
import uuid
from contextlib import asynccontextmanager
import threading

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from app.api.routes import (
    auth,
    chat,
    documents,
    exports,
    health,
    intelligence,
    settings as settings_route,
)
from app.core.config import ROOT_DIR, settings
from app.core.logging import logger, request_id_ctx
from app.core.rate_limit import enforce_rate_limit
from app.db.session import active_db_backend, init_db
from app.services.ingestion.pipeline import dispatch_recovered_jobs, recover_stuck_jobs
from app.services.llm.provider import llm_provider
from app.services.rag.embeddings import embedding_service
from app.services.rag.reranker import reranker_service

_REQ_ID_RE = re.compile(r"^[A-Za-z0-9._\-]{1,64}$")
_FRONTEND_DIST_DIR = ROOT_DIR.parent / "frontend" / "dist"


def _validate_production_config() -> None:
    if not settings.is_production:
        return
    errors: list[str] = []
    if not settings.SECRET_KEY or len(settings.SECRET_KEY.strip()) < 32 or "change-me" in settings.SECRET_KEY:
        errors.append("SECRET_KEY must be a strong secret of at least 32 characters in production.")
    if settings.DEBUG:
        errors.append("DEBUG must be false in production.")
    if settings.DATABASE_FALLBACK_SQLITE or active_db_backend != "postgresql":
        errors.append("PostgreSQL must be active and DATABASE_FALLBACK_SQLITE=false in production.")
    if settings.QDRANT_MODE != "server":
        errors.append("QDRANT_MODE=server is required in production.")
    if not settings.cors_origin_list or "*" in settings.cors_origin_list:
        errors.append("CORS_ORIGINS must specify explicit trusted origins without '*' in production.")
    if not settings.COOKIE_SECURE:
        errors.append("COOKIE_SECURE=true is required in production.")
    if errors:
        raise RuntimeError("Production configuration validation failed: " + " | ".join(errors))


@asynccontextmanager
async def lifespan(app: FastAPI):
    _validate_production_config()
    init_db()
    recovery = recover_stuck_jobs(max_age_seconds=0, re_run_sync=False)
    if recovery["recovered_jobs"] or recovery["failed_jobs"]:
        logger.warning(f"Startup job recovery executed: {recovery}")
    if recovery["recovered_jobs"]:
        threading.Thread(
            target=dispatch_recovered_jobs,
            args=(list(recovery["recovered_jobs"]),),
            name="filesaathi-job-recovery",
            daemon=True,
        ).start()

    if settings.MODEL_PRELOAD_ON_STARTUP:
        embedding_service.embed_query("startup model warmup")
        if settings.RERANKER_ENABLED:
            reranker_service.rerank("warmup query", [{"id": "0", "text": "warmup", "rrf_score": 1.0}])

    logger.info(
        f"FileSaathi backend initialized (env={settings.APP_ENV}, db={active_db_backend}, qdrant={settings.QDRANT_MODE})"
    )
    yield
    await llm_provider.aclose()


app = FastAPI(
    title=settings.APP_NAME,
    description="AI Document Intelligence, RAG Workspace & Study Platform",
    version="1.1.0",
    lifespan=lifespan,
    docs_url="/docs" if settings.EXPOSE_DOCS else None,
    redoc_url="/redoc" if settings.EXPOSE_DOCS else None,
    openapi_url="/openapi.json" if settings.EXPOSE_DOCS else None,
)

_cors_origins = settings.cors_origin_list
_allow_creds = bool(_cors_origins) and "*" not in _cors_origins
app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_credentials=_allow_creds,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-CSRF-Token", "X-Request-ID"],
)


@app.middleware("http")
async def request_context_and_security_headers(request: Request, call_next):
    incoming_id = request.headers.get("X-Request-ID", "").strip()
    req_id = incoming_id if incoming_id and _REQ_ID_RE.match(incoming_id) else uuid.uuid4().hex[:16]
    token = request_id_ctx.set(req_id)
    try:
        response = await call_next(request)
    finally:
        request_id_ctx.reset(token)

    response.headers["X-Request-ID"] = req_id
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "SAMEORIGIN"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; "
        "script-src 'self'; "
        "style-src 'self' 'unsafe-inline'; "
        "img-src 'self' data: blob:; "
        "font-src 'self' data:; "
        "connect-src 'self'; "
        "frame-ancestors 'self'; "
        "base-uri 'self'; "
        "form-action 'self'"
    )
    if request.url.path.startswith("/api/"):
        response.headers.setdefault("Cache-Control", "no-store")
    if settings.is_production:
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    return response


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    req_id = request_id_ctx.get()
    logger.exception(f"Unhandled server error on {request.method} {request.url.path}: {exc}")
    return JSONResponse(
        status_code=500,
        content={"detail": "An internal server error occurred.", "request_id": req_id},
    )


api_deps = [Depends(enforce_rate_limit)]
app.include_router(health.router, prefix="/api")
app.include_router(auth.router, prefix="/api")
app.include_router(documents.router, prefix="/api", dependencies=api_deps)
app.include_router(chat.router, prefix="/api", dependencies=api_deps)
app.include_router(intelligence.router, prefix="/api", dependencies=api_deps)
app.include_router(exports.router, prefix="/api", dependencies=api_deps)
app.include_router(settings_route.router, prefix="/api", dependencies=api_deps)

_assets_dir = _FRONTEND_DIST_DIR / "assets"
if _assets_dir.exists():
    app.mount("/assets", StaticFiles(directory=str(_assets_dir)), name="frontend-assets")


@app.get("/")
def root():
    index_file = _FRONTEND_DIST_DIR / "index.html"
    if index_file.exists():
        return FileResponse(str(index_file))
    payload = {"app": settings.APP_NAME, "health": "/api/health"}
    if settings.EXPOSE_DOCS:
        payload["docs"] = "/docs"
    return payload


@app.get("/{full_path:path}")
def spa_fallback(full_path: str):
    if full_path == "api" or full_path.startswith("api/") or full_path in {"docs", "redoc", "openapi.json"}:
        raise HTTPException(status_code=404, detail="Not found.")
    index_file = _FRONTEND_DIST_DIR / "index.html"
    if not index_file.exists():
        raise HTTPException(status_code=404, detail="Not found.")
    candidate = (_FRONTEND_DIST_DIR / full_path).resolve()
    if _FRONTEND_DIST_DIR.resolve() in candidate.parents and candidate.is_file():
        return FileResponse(str(candidate))
    return FileResponse(str(index_file))
