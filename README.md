# KNOWVIA — Ask. Explore. Understand.

**KNOWVIA** is a private, full-stack **AI Document Intelligence, RAG (Retrieval-Augmented Generation) Workspace, and Study Platform**. Upload your PDFs, Word documents, spreadsheets, slides, notes, or images, ask questions in plain English, and get answers backed by **clickable, verified `[C#]` source citations** pointing to the exact file, page, slide, sheet, or row.

---

## What You Can Do With KNOWVIA

- **Upload Almost Any File (`18+` Formats):**
  - **Documents:** PDF (including scanned PDFs with Tesseract OCR), Word (`.docx`/`.doc`), OpenDocument (`.odt`), EPUB (`.epub`), RTF (`.rtf`), Markdown (`.md`), Plain Text (`.txt`)
  - **Spreadsheets & Data:** CSV (`.csv`), Excel (`.xlsx`/`.xls`), JSON (`.json`), XML (`.xml`), Web Pages (`.html`/`.htm`)
  - **Presentations & Images:** PowerPoint (`.pptx`/`.ppt`), PNG, JPG, TIFF, WebP
- **Ask AI With Verified Citations:** Hybrid semantic (`BAAI/bge-small-en-v1.5` + Qdrant) and keyword (`BM25`) search + Cross-Encoder reranking (`cross-encoder/ms-marco-MiniLM-L-6-v2`). Answers cite `[C1]`, `[C2]`, etc., so you can click any badge to inspect the exact highlighted source quote or preview page.
- **Document Intelligence Tools:**
  - **Summarize & Explain:** 6 summary styles and 7 explanation modes (beginner-friendly through deep technical).
  - **Extract Key Info:** Structured extraction of names, dates, organizations, financial metrics, keywords, and tables.
  - **Compare Files:** Side-by-side comparison highlighting similarities, differences, and numeric discrepancies across multiple files.
  - **Study Helper:** Turn documents into exam notes, flashcards, MCQs, short/long Q&A, practice tests, and revision sheets.
  - **Document Insights & Export Center:** View word/section analytics and export results to **PDF, DOCX, Markdown, TXT, CSV, or XLSX** (with spreadsheet formula sanitization).
- **Private Multi-User Accounts & Security:**
  - Argon2id password hashing, HttpOnly JWT + rotating refresh sessions, CSRF token protection, and strict per-user isolation (each user can only access their own documents, chats, settings, and exports).
- **Works Offline or With Your Favorite AI Provider:**
  - Works out of the box in **Built-in Grounded Extractive Mode** with zero API keys, or connect **Groq, Google Gemini, OpenAI, NVIDIA NIM, Anthropic Claude**, or **local Ollama**.

---

## Tech Stack

- **Backend:** Python `3.13`, FastAPI, SQLAlchemy, Alembic, Qdrant (`local` or `server`), `rank-bm25`, SentenceTransformers (`BAAI/bge-small-en-v1.5`, `cross-encoder/ms-marco-MiniLM-L-6-v2`), PyMuPDF.
- **Frontend:** React `18`, TypeScript, Vite, Tailwind CSS, TanStack Query, Zustand.
- **Database & Optional Workers:** PostgreSQL (with automatic SQLite WAL fallback in local development) and optional Redis + Celery for background jobs.

---

## How to Run This Project on Your Device

### Prerequisites

- **Python `3.11+`** (tested with Python `3.13`)
- **Node.js `18+`** and **npm**
- *(Optional)* **Tesseract OCR** installed on your system if you want OCR text extraction from scanned PDFs/images
- *(Optional)* **PostgreSQL**, **Qdrant Server**, and **Redis** for multi-worker production deployments (not required for local development)

---

### Step 1: Clone the Repository & Configure Environment

```bash
git clone https://github.com/AlokRana01/KNOWVIA-Ask.-Explore.-Understand..git
cd KNOWVIA
```

Create your local `.env` file from `.env.example`:

- **Windows (PowerShell):**
  ```powershell
  Copy-Item .env.example .env
  ```
- **macOS / Linux:**
  ```bash
  cp .env.example .env
  ```

*(Optional)* Open `.env` and add an API key such as `GROQ_API_KEY`, `GEMINI_API_KEY`, or `OPENAI_API_KEY` for conversational LLM answers. Without a key, KNOWVIA safely runs in grounded extractive mode.

---

### Step 2: Set Up the Backend & Download Local AI Models

**Windows (PowerShell):**

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe scripts/download_models.py
```

**macOS / Linux:**

```bash
cd backend
python3 -m venv .venv
./.venv/bin/python -m pip install --upgrade pip
./.venv/bin/python -m pip install -r requirements.txt
./.venv/bin/python scripts/download_models.py
```

> `scripts/download_models.py` caches `BAAI/bge-small-en-v1.5` and `cross-encoder/ms-marco-MiniLM-L-6-v2` locally so the server never needs to download models unexpectedly during user requests.

---

### Step 3: Build & Run the App

#### Option A: Single-Server Mode (Easiest)

Build the frontend once, and let the FastAPI backend serve both the API and web app on one port:

**Windows (PowerShell):**

```powershell
cd frontend
npm install
npm run build

cd ..\backend
.\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000
```

**macOS / Linux:**

```bash
cd frontend
npm install
npm run build

cd ../backend
./.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Open **`http://127.0.0.1:8000`** in your browser.

---

#### Option B: Developer Mode (Hot Reload)

Run the backend in **Terminal 1**:

```powershell
# Windows PowerShell
cd backend
.\.venv\Scripts\uvicorn.exe app.main:app --reload --host 127.0.0.1 --port 8000
```

Run the Vite frontend in **Terminal 2**:

```powershell
cd frontend
npm install
npm run dev
```

Open **`http://localhost:5173`** in your browser (Vite automatically proxies `/api` requests to `http://127.0.0.1:8000`).

---

### First-Time Sign In

1. Open the app in your browser and select **Create Account**.
2. Enter your name, email, and a password (at least **8 characters**, including uppercase, lowercase, and a number).
3. Start on the Home workspace by uploading your own files or clicking **Try with Sample Documents**.
4. *(Note: When starting fresh, the first document upload takes ~10–20 seconds while PyTorch loads the embedding model into memory; subsequent uploads and queries run much faster.)*

---

## Running Tests, Evaluation & Maintenance CLI

### Automated Tests & Checks

```powershell
# Backend unit, integration, auth/IDOR, recovery, security & neural tests
cd backend
.\.venv\Scripts\python.exe -m pytest --ignore=tests/test_e2e_browser.py -v

# Live Chromium Playwright E2E test suite
.\.venv\Scripts\python.exe -m pytest tests/test_e2e_browser.py -v

# Compare real neural RAG vs fallback RAG metrics (12-question suite)
.\.venv\Scripts\python.exe -m evaluation.run_eval --compare

# Frontend strict TypeScript check & unit tests
cd ..\frontend
npm run typecheck
npm test
```

### Backup, Restore & Index Recovery CLI

```powershell
cd backend
.\.venv\Scripts\python.exe scripts/maintenance.py backup --label manual
.\.venv\Scripts\python.exe scripts/maintenance.py verify ..\data\backups\<backup_file>.zip
.\.venv\Scripts\python.exe scripts/maintenance.py restore ..\data\backups\<backup_file>.zip
.\.venv\Scripts\python.exe scripts/maintenance.py rebuild-indexes
.\.venv\Scripts\python.exe scripts/maintenance.py recover-jobs
```

---

## Project Structure & Further Reading

- `backend/` — FastAPI server, Alembic migrations, ingestion pipeline, hybrid RAG, LLM providers, CLI tools, and automated tests.
- `frontend/` — React + TypeScript UI, authentication screens, document viewer, chat, study tools, and tests.
- [API_DOCUMENTATION.md](API_DOCUMENTATION.md) — Complete REST & SSE endpoint reference.
- [ARCHITECTURE.md](ARCHITECTURE.md) — System design and component overview.

---

## Feedback, Suggestions & Contributing

If you have any suggestions, feature ideas, bug reports, or want to help improve **KNOWVIA**, feel free to open an **Issue** or submit a **Pull Request** on GitHub. Feedback, ideas, and contributions from the community are always welcome!
