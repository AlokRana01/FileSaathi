# FileSaathi — API Documentation

Base URL: `/api` (e.g. `http://127.0.0.1:8000/api`)

All routes except `GET /api/health` and `POST /api/auth/{register,login,refresh,logout}` require authentication via either `Authorization: Bearer <access_token>` or HttpOnly session cookie (`knowvia_access_token`) plus `X-CSRF-Token` matching `knowvia_csrf` on state-changing requests.

---

## Authentication (`/api/auth`)
- `POST /api/auth/register` — Creates a user account (`email`, `display_name`, `password`), hashes with Argon2id, creates default `UserSetting`, and issues access + refresh + CSRF tokens/cookies.
- `POST /api/auth/login` — Authenticates credentials with constant timing guard on unknown accounts.
- `POST /api/auth/refresh` — Rotates refresh session token (revoking prior token) and re-issues tokens/cookies.
- `POST /api/auth/logout` — Revokes active refresh session (`logout_all=true` increments `token_version`) and clears auth cookies.
- `GET /api/auth/me` — Returns current authenticated user profile.

## Health & Operations (`/api/health`)
- `GET /api/health` — Minimal unauthenticated liveness check (`{"status": "ok", "app": "FileSaathi"}`).
- `GET /api/health/details` *(authenticated)* — Database backend, Qdrant mode, vector manifest, model fallback state, OCR status, and active LLM provider/model.
- `POST /api/health/maintenance/backup` *(admin only)* — Creates a checksum-verified workspace ZIP backup.
- `POST /api/health/maintenance/rebuild-indexes` *(admin only)* — Reconstructs Qdrant and BM25 indexes from persisted SQL document chunks.

## Documents (`/api/documents`)
- `POST /api/documents/upload` — Bounded multipart upload (`files`, `chunking_strategy`, `chunk_size`, `chunk_overlap`, optional `sync`). Enforces `MAX_UPLOAD_FILES`, size, magic signatures, archive structural/size limits, NUL-byte rejection, and per-user SHA-256 deduplication.
- `GET /api/documents` — Paginated library scoped to current user (`q`, `file_type`, `status`, `page`, `page_size`).
- `GET /api/documents/{document_id}` — Document details and processing job history (owned documents only; `404` otherwise).
- `GET /api/documents/{document_id}/content` — Extracted chunks and preview URL (`/api/documents/{id}/file`).
- `GET /api/documents/{document_id}/file` — Serves raw document with `X-Content-Type-Options: nosniff`; HTML/XML/SVG forced to safe `text/plain` `attachment`.
- `POST /api/documents/{document_id}/reindex` — Atomically re-chunks and re-indexes a document, preserving prior valid SQL/Qdrant/BM25 indexes on failure.
- `DELETE /api/documents/{document_id}` — Removes SQL record (`CitationRecord.document_id` set `NULL`), vectors, BM25 entries, and disk artifact.

## Chat & Citations (`/api/chat`)
- `GET /api/chat/conversations` — Lists user's conversations.
- `POST /api/chat/conversations` — Creates a conversation scoped to owned `document_ids`.
- `PATCH /api/chat/conversations/{conversation_id}` — Renames or updates scoped owned documents.
- `DELETE /api/chat/conversations/{conversation_id}` — Deletes conversation and messages.
- `GET /api/chat/conversations/{conversation_id}/messages` — Retrieves messages and verified citations.
- `GET /api/chat/conversations/{conversation_id}/suggestions` — Suggests grounded starter questions for scoped documents.
- `POST /api/chat/conversations/{conversation_id}/ask` — Non-streaming RAG response with bound citations.
- `POST /api/chat/conversations/{conversation_id}/stream` — Server-Sent Events (`meta`, `token`, `citations`, `done`) RAG response.

## Document Intelligence (`/api/intelligence`)
- `GET /api/intelligence/dashboard` — Aggregate document stats, recent documents, and recent conversations for current user.
- `GET /api/intelligence/analytics/{document_id}` — Structure outline, keywords, topics, extracted tables, and latest processing job.
- `POST /api/intelligence/summarize` — `short | detailed | executive | chapter | section | takeaways`.
- `POST /api/intelligence/explain` — `beginner | simple | technical | step_by_step | terminology | examples | passage`.
- `POST /api/intelligence/extract` — Entities, dates, organizations, financial metrics, keywords, and tables.
- `POST /api/intelligence/compare` — Cross-document comparison for 2+ distinct owned indexed documents.
- `POST /api/intelligence/study` — `exam_notes | short_qa | long_qa | mcq | flashcards | practice_test | topics | revision`.

## Export Center (`/api/exports`)
- `POST /api/exports/generate` — Exports content/citations/tables to `pdf`, `docx`, `md`, `txt`, `csv`, or `xlsx` (with CSV/XLSX formula neutralization).
- `GET /api/exports/history` — Lists recent exports for current user.
- `GET /api/exports/{export_id}/download` — Downloads export within contained `exports` directory.
- `DELETE /api/exports/{export_id}` — Deletes an owned export record and file.

## Settings (`/api/settings`)
- `GET /api/settings` — Returns current user's preferences and redacted provider configuration status.
- `PUT /api/settings` — Updates validated LLM provider/model, retrieval depth, hybrid alpha, reranker, and chunk size/overlap settings (`chunk_overlap < chunk_size`).

## Error Format
- HTTP 4xx errors return `{"detail": "..."}`.
- Unexpected server errors (`500`) log full trace server-side and return opaque `{"detail": "An internal server error occurred.", "request_id": "..."}`.
