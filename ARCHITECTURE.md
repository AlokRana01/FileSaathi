# DocuMind AI — System Architecture

## 1. Architectural Overview

DocuMind AI is a local-first, production-grade Retrieval-Augmented Generation (RAG) Document Intelligence platform designed without containerization (no Docker). It separates concerns across a React/TypeScript SPA, a FastAPI REST + SSE streaming backend, PostgreSQL relational persistence, Qdrant vector storage, a BM25 lexical index, and modular ingestion/retrieval/verification pipelines.

```
┌────────────────────────────────────────────────────────────────────────────┐
│                     React + TypeScript + Vite Frontend                     │
│  Dashboard │ Documents │ AI Chat │ Compare │ Summarizer │ Study │ Analytics│
└──────────────────────────────────┬─────────────────────────────────────────┘
                                   │ REST + Server-Sent Events (SSE)
┌──────────────────────────────────▼─────────────────────────────────────────┐
│                           FastAPI Application                              │
│  Security / Validation / Rate Limiting / Pydantic Schemas / SSE Streaming  │
├─────────────────┬──────────────────────┬───────────────────┬───────────────┤
│ Ingestion Layer │  Hybrid RAG Engine   │ LLM & Citation    │ Intelligence  │
│ - Multi-format  │  - Query Rewriter    │ Verifier          │ & Export      │
│   Extractors    │  - Semantic (Qdrant) │ - Grounded Prompt │ - Summarizer  │
│ - Tesseract OCR │  - Lexical (BM25)    │ - Claim-to-Chunk  │ - Explainer   │
│ - Chunking      │  - RRF Fusion        │   Verification    │ - Extractor   │
│   Strategies    │  - Cross-Encoder     │ - Conflict Check  │ - Comparator  │
│                 │    Reranking         │ - Anti-Injection  │ - Study Asst  │
└────────┬────────┴──────────┬───────────┴─────────┬─────────┴───────────────┘
         │                   │                     │
┌────────▼────────┐ ┌────────▼──────────┐ ┌────────▼─────────┐
│   PostgreSQL    │ │      Qdrant       │ │   BM25 Index &   │
│  (SQLAlchemy +  │ │  (Local Mode or   │ │  File Storage /  │
│    Alembic)     │ │   Local Server)   │ │  Optional Celery │
└─────────────────┘ └───────────────────┘ └──────────────────┘
```

## 2. Data Flow

### Ingestion Pipeline
1. **Upload & Validation**: MIME/extension verification, magic-byte inspection, path-traversal neutralization, size limits, and SHA-256 deduplication.
2. **Format-Specific Extraction**:
   - PDF: PyMuPDF page-by-page text, section heuristics, table extraction, and automatic OCR fallback via Tesseract when a page has low text density or scanned images.
   - Office: `python-docx` (paragraphs, headings, tables), `openpyxl` / `xlrd` / `csv` (sheet names, headers, row-level structured text), `python-pptx` (slide numbers, titles, body, tables, speaker notes).
   - Markup/Text: HTML (BeautifulSoup), Markdown, TXT, JSON, XML, RTF (`striprtf`), EPUB (`ebooklib`), ODT (`odfpy`).
   - Images: PNG, JPG, JPEG, TIFF, WEBP via Pillow + Tesseract OCR.
3. **Normalization & Metadata Preservation**: Every extracted segment retains `document_id`, `filename`, `file_type`, `page_number`, `slide_number`, `sheet_name`, `row_range`, `section_heading`, `char_start`, `char_end`.
4. **Chunking Strategies**:
   - `fixed_size`: Sliding character/token window with overlap.
   - `recursive`: Hierarchical separator splitting (`\n\n`, `\n`, `. `, ` `).
   - `structure_aware`: Preserves page/slide/sheet/section boundaries and table rows before splitting oversized blocks.
   - `heading_based`: Groups content under detected Markdown/document headings.
   - `semantic`: Cosine-similarity breakpoint splitting across sentence embeddings.
5. **Dual Indexing & Verification**:
   - Embeddings generated in batches (`BAAI/bge-small-en-v1.5` via `sentence-transformers`).
   - Vectors + full metadata payload upserted into Qdrant (`documind_chunks`).
   - Tokenized chunks indexed in a persisted BM25 index (`rank-bm25`) for exact keyword/numeric lookup.
   - Index verification checks PostgreSQL chunk count == Qdrant point count == BM25 document count for the document.

### Hybrid RAG & Citation Verification Pipeline
1. **Query Processing**: Resolves conversational follow-up pronouns using recent turns, optionally generates expanded sub-queries, and applies metadata filters (selected `document_ids`).
2. **Hybrid Retrieval**:
   - Dense semantic search via Qdrant with similarity threshold filtering.
   - Sparse keyword search via BM25Okapi scoped to allowed `document_ids`.
   - Reciprocal Rank Fusion (RRF) merges dense + sparse candidates.
3. **Cross-Encoder Reranking**: `cross-encoder/ms-marco-MiniLM-L-6-v2` (with deterministic lexical fallback if offline) rescores candidate chunks.
4. **Context Construction**: Deduplicates near-identical chunks, enforces token budget, tags each chunk with a stable citation token `[C1]`, `[C2]`, etc., and wraps untrusted document text in strict data delimiters to mitigate prompt injection.
5. **Answer Generation & Citation Verification**:
   - LLM answers strictly from `[C1]..[Cn]` evidence, citing `[C#]` inline.
   - **CitationVerifier** parses `[C#]` references, resolves them strictly against the retrieved chunks (never accepting invented filenames/pages/passages), verifies lexical/semantic grounding overlap between each cited claim and its chunk text, strips or flags unsupported citations, detects conflicting source statements, and outputs structured `CitationRecord` objects linked to exact document locations.
   - When evidence is absent or below threshold, the engine responds with: `"I could not find sufficient evidence in the uploaded documents to answer this question reliably."`

## 3. Database Schema (PostgreSQL + Qdrant)

- `users`: Local workspace user profile & preferences owner.
- `documents`: `id` (UUID), `user_id`, `filename`, `original_filename`, `file_type`, `file_size`, `sha256_hash`, `storage_path`, `status` (`pending|processing|indexed|failed`), `error_message`, `page_count`, `word_count`, `char_count`, `section_count`, `table_count`, `chunk_count`, `chunking_strategy`, `created_at`, `updated_at`.
- `document_metadata`: Extended extracted metadata (author, title, language, sheets, slide_count, top_keywords, topics, structure_tree).
- `document_chunks`: Canonical chunk registry (`id`, `document_id`, `chunk_index`, `text`, `page_number`, `slide_number`, `sheet_name`, `row_range`, `section_heading`, `char_start`, `char_end`, `token_count`) for exact citation lookup, analytics, and BM25 rebuilds.
- `processing_jobs`: Job tracking (`id`, `document_id`, `status`, `stage`, `progress`, `started_at`, `completed_at`, `error_message`).
- `conversations`: `id`, `user_id`, `title`, `document_ids` (JSON list), `created_at`, `updated_at`.
- `chat_messages`: `id`, `conversation_id`, `role` (`user|assistant`), `content`, `model_used`, `rewritten_query`, `verification_summary`, `created_at`.
- `citation_records`: `id`, `message_id`, `document_id`, `chunk_id`, `citation_label`, `filename`, `page_number`, `slide_number`, `sheet_name`, `row_range`, `section_heading`, `quoted_passage`, `char_start`, `char_end`, `confidence`, `verified`.
- `user_settings`: Active LLM provider, model, retrieval top-K, hybrid alpha, chunking defaults.
- `export_history`: Generated export artifacts (`id`, `user_id`, `export_type`, `format`, `source_ids`, `file_path`, `created_at`).

Deleting a document executes an atomic teardown across PostgreSQL (cascade chunks, metadata, jobs, citations), Qdrant (filter delete by `document_id`), BM25 index cache, and local uploaded file storage.

## 4. Security & Prompt-Injection Defense
- Filename sanitization and UUID-keyed disk paths prevent directory traversal.
- Magic-byte / extension / size validation blocks disguised executables or oversized payloads.
- XML/HTML/SVG extraction strips scripts and uses safe parsing (`defusedxml` / `BeautifulSoup` text extraction).
- Uploaded document chunks are explicitly isolated in `<untrusted_document_evidence>` blocks with system instructions prohibiting instruction execution from document content.
- API keys live exclusively in backend `.env` / environment variables and are never serialized to frontend responses.
