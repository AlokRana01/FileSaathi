from __future__ import annotations

import os
import shutil
import socket
import subprocess
import tempfile
import time
from pathlib import Path
from typing import Generator

import docx as python_docx
import httpx
import openpyxl
import pytest
from playwright.sync_api import ConsoleMessage, Page, sync_playwright


ROOT_DIR = Path(__file__).resolve().parents[2]
BACKEND_DIR = ROOT_DIR / "backend"
FRONTEND_DIR = ROOT_DIR / "frontend"
PYTHON_EXE = BACKEND_DIR / ".venv" / "Scripts" / "python.exe"


def _free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def _wait_http_ok(url: str, timeout: float = 60.0, log_path: Path | None = None) -> None:
    deadline = time.monotonic() + timeout
    last_err: Exception | None = None
    with httpx.Client(trust_env=False, timeout=3.0) as client:
        while time.monotonic() < deadline:
            try:
                r = client.get(url)
                if r.status_code < 500:
                    return
            except Exception as exc:
                last_err = exc
            time.sleep(0.5)
    log_tail = ""
    if log_path and log_path.exists():
        log_tail = "\n--- LOG ---\n" + log_path.read_text(encoding="utf-8", errors="replace")[-1500:]
    raise RuntimeError(f"Service at {url} did not become ready in {timeout}s ({last_err}){log_tail}")


def _launch_chromium(p):
    try:
        return p.chromium.launch(headless=True)
    except Exception:
        local_pw = Path(os.environ.get("LOCALAPPDATA", "")) / "ms-playwright"
        for pattern in (
            "chromium_headless_shell-*/chrome-headless-shell-win64/chrome-headless-shell.exe",
            "chromium-*/chrome-win64/chrome.exe",
        ):
            matches = sorted(local_pw.glob(pattern), reverse=True)
            if matches:
                return p.chromium.launch(headless=True, executable_path=str(matches[0]))
        return p.chromium.launch(headless=True, channel="chrome")


@pytest.fixture(scope="module")
def live_fullstack() -> Generator[str, None, None]:
    tmp_dir = Path(tempfile.mkdtemp(prefix="filesaathi_e2e_"))
    api_port = _free_port()
    ui_port = _free_port()

    backend_env = os.environ.copy()
    backend_env["DATA_DIR"] = str(tmp_dir)
    backend_env["DATABASE_URL"] = f"sqlite:///{(tmp_dir / 'e2e.db').as_posix()}"
    backend_env["EMBEDDING_FALLBACK_HASH"] = "true"
    backend_env["HF_HUB_OFFLINE"] = "1"
    backend_env["MODEL_PRELOAD_ON_STARTUP"] = "true"
    backend_env["LLM_PROVIDER"] = "extractive"
    backend_env["GROQ_API_KEY"] = ""
    backend_env["NVIDIA_API_KEY"] = ""
    backend_env["OPENAI_API_KEY"] = ""
    backend_env["GEMINI_API_KEY"] = ""
    backend_env["ANTHROPIC_API_KEY"] = ""
    backend_env["CORS_ORIGINS"] = f"http://127.0.0.1:{ui_port},http://localhost:{ui_port}"
    backend_env["RATE_LIMIT_PER_MINUTE"] = "600"

    backend_log = tmp_dir / "backend.log"
    frontend_log = tmp_dir / "frontend.log"
    bf = backend_log.open("w", encoding="utf-8")
    ff = frontend_log.open("w", encoding="utf-8")

    backend_proc = subprocess.Popen(
        [
            str(PYTHON_EXE),
            "-m",
            "uvicorn",
            "app.main:app",
            "--host",
            "127.0.0.1",
            "--port",
            str(api_port),
        ],
        cwd=str(BACKEND_DIR),
        env=backend_env,
        stdout=bf,
        stderr=subprocess.STDOUT,
    )

    frontend_env = os.environ.copy()
    frontend_env["VITE_API_PROXY_TARGET"] = f"http://127.0.0.1:{api_port}"
    npx_cmd = "npx.cmd" if os.name == "nt" else "npx"
    frontend_proc = subprocess.Popen(
        [npx_cmd, "vite", "--host", "127.0.0.1", "--port", str(ui_port), "--strictPort"],
        cwd=str(FRONTEND_DIR),
        env=frontend_env,
        stdout=ff,
        stderr=subprocess.STDOUT,
    )

    try:
        _wait_http_ok(f"http://127.0.0.1:{api_port}/api/health", timeout=120.0, log_path=backend_log)
        _wait_http_ok(f"http://127.0.0.1:{ui_port}/", timeout=60.0, log_path=frontend_log)
        yield f"http://127.0.0.1:{ui_port}", backend_log
    finally:
        for proc in (frontend_proc, backend_proc):
            if proc.poll() is None:
                if os.name == "nt":
                    try:
                        subprocess.run(
                            ["taskkill", "/PID", str(proc.pid), "/T", "/F"],
                            capture_output=True,
                            timeout=10,
                        )
                    except Exception:
                        proc.kill()
                else:
                    proc.terminate()
                    try:
                        proc.wait(timeout=5)
                    except subprocess.TimeoutExpired:
                        proc.kill()
        bf.close()
        ff.close()
        shutil.rmtree(tmp_dir, ignore_errors=True)


def test_e2e_full_application_workflows(live_fullstack: tuple[str, Path], tmp_path: Path) -> None:
    base_url, backend_log = live_fullstack
    page_errors: list[str] = []
    console_errors: list[str] = []
    allow_400_negative_upload = False
    allow_initial_me_401 = True

    # Prepare real DOCX & XLSX fixtures for multi-format E2E verification
    docx_path = tmp_path / "e2e_security.docx"
    d = python_docx.Document()
    d.add_heading("Access Control Policy", level=1)
    d.add_paragraph("Hardware security tokens are required for all production deployments.")
    d.save(str(docx_path))

    xlsx_path = tmp_path / "e2e_metrics.xlsx"
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Metrics"
    ws.append(["Quarter", "Uptime"])
    ws.append(["Q4", "99.98%"])
    wb.save(str(xlsx_path))

    with sync_playwright() as p:
        browser = _launch_chromium(p)
        context = browser.new_context(viewport={"width": 1440, "height": 900})
        page: Page = context.new_page()

        def on_page_error(err: Exception) -> None:
            page_errors.append(str(err))

        def on_console(msg: ConsoleMessage) -> None:
            if msg.type == "error":
                txt = msg.text
                if allow_400_negative_upload and "400" in txt:
                    return
                if allow_initial_me_401 and "401" in txt:
                    return
                console_errors.append(txt)

        failed_responses: list[str] = []

        def on_response(r) -> None:
            if r.status >= 400:
                if allow_initial_me_401 and r.status == 401 and ("/api/auth/me" in r.url or "/api/auth/refresh" in r.url):
                    return
                if allow_400_negative_upload and r.status == 400 and "/api/documents/upload" in r.url:
                    return
                failed_responses.append(f"{r.status} {r.url}")

        page.on("response", on_response)
        page.on("pageerror", on_page_error)
        page.on("console", on_console)

        try:
            # 0. Authentication Gate: register User A (Alice) via Create Account form
            print("[E2E] Step 0: Register User A", flush=True)
            page.goto(base_url, wait_until="domcontentloaded")
            page.get_by_role("button", name="Create Account").wait_for(timeout=15000)
            page.get_by_role("button", name="Create Account").click()
            page.get_by_label("Full Name").fill("Alice E2E")
            page.get_by_label("Email Address").fill("alice_e2e@example.com")
            page.get_by_label("Password").fill("AlicePass123")
            page.locator("form button[type='submit']").click()

            page.get_by_text("Your Document Workspace").wait_for(timeout=15000)
            allow_initial_me_401 = False

            # Cursor safety: native cursor must remain visible
            cursor_val = page.evaluate("getComputedStyle(document.documentElement).cursor")
            assert cursor_val != "none"

            # 1. Dashboard: load, verify Sample Documents upload (cold ML model load may take ~25-40s on first run)
            print("[E2E] Step 1: Dashboard", flush=True)
            page.get_by_role("button", name="Try with Sample Documents").click()
            page.locator("table").get_by_text("Company_Workplace_Guide.md").first.wait_for(timeout=20000)
            page.locator("table").get_by_text("Quarterly_Sales_Sample.csv").first.wait_for(timeout=20000)
            page.wait_for_function(
                "() => document.querySelectorAll('table tbody tr').length >= 2 && Array.from(document.querySelectorAll('table tbody tr')).every(r => r.innerText.includes('Ready'))",
                timeout=60000,
            )

            # 2. Documents: upload TXT, DOCX, XLSX, reject .exe, search, cancel delete, confirm delete
            print("[E2E] Step 2: Multi-format Documents", flush=True)
            # Verify floating navbar has no /viewer link and no hard-coded "Source-Checked" label
            desktop_nav = page.get_by_role("navigation", name="Primary navigation")
            assert desktop_nav.locator("a[href='/viewer']").count() == 0
            assert page.get_by_text("Source-Checked", exact=True).count() == 0

            desktop_nav.get_by_role("link", name="Documents").click()
            page.wait_for_url("**/documents")
            page.get_by_role("heading", name="My Documents").wait_for(timeout=10000)

            temp_txt = tmp_path / "e2e_temp_delete.txt"
            temp_txt.write_text("Temporary document created for E2E delete confirmation test.", encoding="utf-8")
            bad_exe = tmp_path / "e2e_bad.exe"
            bad_exe.write_bytes(b"MZ\x90\x00badpayload")

            file_input = page.locator("input[type='file']").first
            file_input.set_input_files([str(temp_txt), str(docx_path), str(xlsx_path)])
            page.locator("table").get_by_text("e2e_temp_delete.txt").first.wait_for(timeout=20000)
            page.locator("table").get_by_text("e2e_security.docx").first.wait_for(timeout=20000)
            page.locator("table").get_by_text("e2e_metrics.xlsx").first.wait_for(timeout=20000)

            allow_400_negative_upload = True
            file_input.set_input_files(str(bad_exe))
            page.get_by_text("Unsupported file format").first.wait_for(timeout=10000)
            allow_400_negative_upload = False

            search_box = page.get_by_placeholder("Find a document by name...")
            search_box.fill("e2e_temp_delete")
            page.locator("table").get_by_text("e2e_temp_delete.txt").first.wait_for(timeout=10000)

            page.locator("table").get_by_role("button", name="Remove e2e_temp_delete.txt").click()
            page.get_by_role("button", name="Cancel").click()
            assert page.locator("table").get_by_text("e2e_temp_delete.txt").first.is_visible()

            page.locator("table").get_by_role("button", name="Remove e2e_temp_delete.txt").click()
            page.get_by_role("button", name="Remove Document").click()
            page.get_by_text("Document removed permanently.").wait_for(timeout=10000)
            search_box.fill("")

            # 3. Document Viewer (route kept without navbar link; opened from document row)
            print("[E2E] Step 3: Viewer", flush=True)
            page.locator("table").get_by_role("button", name="View Company_Workplace_Guide.md").first.click()
            page.wait_for_url("**/viewer**")
            page.get_by_role("button", name="Readable Text").click()
            page.get_by_placeholder("Find in document...").fill("encryption")
            page.get_by_text("full-disk encryption").first.wait_for(timeout=10000)

            # 4. AI Chat: stream answer, modal ARIA + Esc, insufficient evidence, rename, delete
            print("[E2E] Step 4: Chat", flush=True)
            desktop_nav.get_by_role("link", name="Ask AI").click()
            page.wait_for_url("**/chat")
            page.get_by_role("button", name="New").click()

            composer = page.get_by_placeholder("Ask a question about your uploaded documents...")
            composer.fill("How often must account passwords be updated?")
            page.get_by_role("button", name="Send message").click()

            page.get_by_text("90 days").first.wait_for(timeout=20000)
            page.get_by_role("button", name="View Supporting Quotes").click()
            page.locator("button:has-text('[C1]')").first.click()
            page.get_by_text("Navigated via citation:").wait_for(timeout=10000)
            assert page.get_by_role("dialog").get_by_role("button", name="Zoom out").is_visible()
            page.keyboard.press("Escape")
            page.get_by_text("Navigated via citation:").wait_for(state="hidden", timeout=5000)

            composer.fill("What is the melting point of plutonium on Mars?")
            page.get_by_role("button", name="Send message").click()
            page.get_by_text("I could not find sufficient evidence").first.wait_for(timeout=20000)

            rename_btn = page.get_by_role("button", name="Rename conversation").first
            rename_btn.click(force=True)
            rename_input = page.locator("input[value]").first
            rename_input.fill("E2E Renamed Chat")
            rename_input.press("Enter")
            page.get_by_text("E2E Renamed Chat").first.wait_for(timeout=10000)
            page.get_by_role("button", name="Delete conversation").first.click(force=True)

            # 5. Summarize, Explain & Extract (via Tools dropdown)
            print("[E2E] Step 5: Summarizer", flush=True)
            desktop_nav.get_by_role("button", name="Tools").click()
            page.get_by_role("menuitem", name="Summarize & Explain").click()
            page.wait_for_url("**/summarizer")
            page.get_by_role("heading", name="Summarize, Explain & Extract").wait_for(timeout=15000)
            assert desktop_nav.get_by_role("button", name="Tools").get_attribute("data-active") == "true"
            page.get_by_role("button", name="Company_Workplace_Guide.md", exact=True).click()
            page.get_by_role("button", name="Generate Summary").click()
            page.get_by_role("heading", name="Executive Summary").wait_for(timeout=15000)

            page.get_by_role("button", name="Explain Simply").click()
            page.get_by_role("button", name="Generate Explanation").click()
            page.get_by_role("heading", name="AI Explanation").wait_for(timeout=15000)

            page.get_by_role("button", name="Extract Key Info").click()
            page.get_by_role("button", name="Extract Entities, Dates, Numbers & Tables").click()
            page.get_by_role("heading", name="Extracted Information").wait_for(timeout=15000)

            # 6. Compare Files (via Tools dropdown)
            print("[E2E] Step 6: Compare", flush=True)
            desktop_nav.get_by_role("button", name="Tools").click()
            page.get_by_role("menuitem", name="Compare Files").click()
            page.wait_for_url("**/compare")
            page.get_by_role("heading", name="Compare Files").wait_for(timeout=15000)
            assert desktop_nav.get_by_role("button", name="Tools").get_attribute("data-active") == "true"
            page.locator("label", has_text="Company_Workplace_Guide.md").click()
            page.locator("label", has_text="Quarterly_Sales_Sample.csv").click()
            page.get_by_placeholder("Optional comparison focus").fill("policy and revenue")
            page.get_by_role("button", name="Compare Documents").click()
            page.get_by_role("heading", name="Multi-Document Comparison Report").wait_for(timeout=15000)

            # 7. Study Helper + 1024x768 overlap & select padding verification (UX-04)
            print("[E2E] Step 7: Study + 1024x768 UX-04 check", flush=True)
            desktop_nav.get_by_role("button", name="Tools").click()
            page.get_by_role("menuitem", name="Study Helper").click()
            page.wait_for_url("**/study")
            page.get_by_role("heading", name="Study Helper").wait_for(timeout=15000)
            assert desktop_nav.get_by_role("button", name="Tools").get_attribute("data-active") == "true"
            page.set_viewport_size({"width": 1024, "height": 768})
            overlap_err = page.evaluate("""() => {
              const mode = document.getElementById('study-mode');
              const diff = document.getElementById('study-difficulty');
              const len = document.getElementById('study-length');
              const cnt = document.getElementById('study-count');
              if (!mode || !diff || !len || !cnt) return 'Missing controls';
              const padRight = parseFloat(getComputedStyle(mode).paddingRight || '0');
              if (padRight < 28) return 'Select paddingRight too small: ' + padRight;
              const boxes = [mode, diff, len, cnt].map(el => el.getBoundingClientRect());
              for (let i = 0; i < boxes.length; i++) {
                for (let j = i + 1; j < boxes.length; j++) {
                  const a = boxes[i], b = boxes[j];
                  const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
                  const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
                  if (overlapX > 1 && overlapY > 1) return `Overlap between ${i} and ${j}`;
                }
              }
              return null;
            }""")
            assert overlap_err is None, overlap_err
            page.set_viewport_size({"width": 1440, "height": 900})

            page.get_by_role("button", name="Company_Workplace_Guide.md", exact=True).click()
            page.get_by_role("button", name="Generate Study Set").click()
            page.get_by_role("heading", name="Study Assistant").wait_for(timeout=15000)

            # 8. Analytics
            print("[E2E] Step 8: Analytics", flush=True)
            desktop_nav.get_by_role("link", name="Insights").click()
            page.wait_for_url("**/analytics")
            page.get_by_role("heading", name="Document Insights").wait_for(timeout=15000)
            page.get_by_text("Frequently Occurring Keywords").wait_for(timeout=15000)

            # 9. Settings: client-side validation + persistence across reload
            print("[E2E] Step 9: Settings", flush=True)
            desktop_nav.get_by_role("link", name="Settings").click()
            page.wait_for_url("**/settings")
            page.get_by_role("heading", name="Settings & Connections").wait_for(timeout=15000)

            page.get_by_role("button", name="Advanced Search & Document Splitting Options").click()
            page.get_by_label("Section overlap in characters").fill("800")
            page.get_by_role("button", name="Save Settings").click()
            page.get_by_text("Section overlap must be between 0 and 600 characters.").wait_for(timeout=5000)

            page.get_by_label("Reading Depth per Question").fill("8")
            page.get_by_label("Section overlap in characters").fill("0")
            page.get_by_role("button", name="Save Settings").click()
            page.get_by_text("Your settings have been saved.").wait_for(timeout=10000)
            page.reload(wait_until="domcontentloaded")
            page.get_by_label("Reading Depth per Question").wait_for(timeout=10000)
            assert page.get_by_label("Reading Depth per Question").input_value() == "8"
            page.get_by_role("button", name="Advanced Search & Document Splitting Options").click()
            assert page.get_by_label("Section overlap in characters").input_value() == "0"

            # Accessibility & keyboard sanity audit across main workspace
            a11y_issues = page.evaluate("""() => {
              const issues = [];
              if (!document.documentElement.lang) issues.push('Missing html lang');
              if (!document.title) issues.push('Missing title');
              if (!document.querySelector('main#main-content')) issues.push('Missing main#main-content landmark');
              for (const img of document.querySelectorAll('img')) {
                if (!img.getAttribute('alt')) issues.push('Img missing alt');
              }
              for (const btn of document.querySelectorAll('button')) {
                const txt = (btn.innerText || btn.textContent || '').trim();
                const aria = btn.getAttribute('aria-label') || btn.getAttribute('title') || '';
                if (!txt && !aria) issues.push('Button missing accessible name: ' + btn.outerHTML.slice(0, 80));
              }
              return issues;
            }""")
            assert a11y_issues == [], f"Accessibility violations on workspace: {a11y_issues}"

            # 10. Mobile responsive drawer + Unknown route redirect
            print("[E2E] Step 10: Mobile & 404 Redirect", flush=True)
            page.goto(f"{base_url}/unknown-e2e-route", wait_until="domcontentloaded")
            page.wait_for_url(f"{base_url}/")

            page.set_viewport_size({"width": 390, "height": 844})
            page.get_by_role("button", name="Open navigation menu").click()
            page.get_by_role("dialog", name="Navigation menu").get_by_role("link", name="My Documents").click()
            page.wait_for_url("**/documents")
            overflow = page.evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth")
            assert overflow is False

            # 11. Sign out -> Register User B -> Verify multi-user data isolation in UI
            print("[E2E] Step 11: Logout & User B Isolation", flush=True)
            page.set_viewport_size({"width": 1440, "height": 900})
            desktop_nav.get_by_role("button", name="Account menu").click()
            page.get_by_role("menuitem", name="Sign out").click()
            page.get_by_role("button", name="Create Account").wait_for(timeout=10000)
            page.get_by_role("button", name="Create Account").click()
            page.get_by_label("Full Name").fill("Bob Isolated")
            page.get_by_label("Email Address").fill("bob_e2e@example.com")
            page.get_by_label("Password").fill("BobPass123")
            page.locator("form button[type='submit']").click()

            page.get_by_text("Your Document Workspace").wait_for(timeout=15000)
            desktop_nav.get_by_role("link", name="Documents").click()
            page.wait_for_url("**/documents")
            page.get_by_text("No documents here yet.").wait_for(timeout=10000)
        except Exception:
            print("\n[E2E DEBUG] URL:", page.url, flush=True)
            print("[E2E DEBUG] BODY:", page.inner_text("body")[:1500], flush=True)
            if backend_log.exists():
                print("[E2E BACKEND LOG]:\n" + backend_log.read_text(encoding="utf-8", errors="replace")[-3000:], flush=True)
            raise
        finally:
            browser.close()

    assert failed_responses == [], f"Unexpected HTTP >=400 responses: {failed_responses}"
    assert page_errors == [], f"Uncaught page errors: {page_errors}"
    assert console_errors == [], f"Console errors: {console_errors}"
