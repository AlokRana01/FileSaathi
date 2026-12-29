from __future__ import annotations

import os
import shutil
import tempfile
from pathlib import Path
from typing import Generator

import pytest

_TEST_TMP = Path(tempfile.mkdtemp(prefix="documind_test_"))
os.environ["DATA_DIR"] = str(_TEST_TMP)
os.environ["DATABASE_URL"] = f"sqlite:///{(_TEST_TMP / 'test_documind.db').as_posix()}"
os.environ["EMBEDDING_FALLBACK_HASH"] = "true"
os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["LLM_PROVIDER"] = "extractive"
for _k in ("OPENAI_API_KEY", "GEMINI_API_KEY", "GROQ_API_KEY", "NVIDIA_API_KEY", "ANTHROPIC_API_KEY"):
    os.environ[_k] = ""

from fastapi.testclient import TestClient  # noqa: E402
from app.core.rate_limit import auth_rate_limiter, rate_limiter  # noqa: E402
from app.db.session import init_db  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture(scope="session", autouse=True)
def isolated_test_env() -> Generator[Path, None, None]:
    init_db()
    yield _TEST_TMP
    shutil.rmtree(_TEST_TMP, ignore_errors=True)


@pytest.fixture(scope="session")
def primary_auth_headers(isolated_test_env: Path) -> dict[str, str]:
    with TestClient(app) as c:
        res = c.post(
            "/api/auth/register",
            json={
                "email": "qa_primary@example.com",
                "display_name": "QA Primary User",
                "password": "StrongPassword123",
            },
        )
        if res.status_code == 409:
            res = c.post(
                "/api/auth/login",
                json={"email": "qa_primary@example.com", "password": "StrongPassword123"},
            )
        assert res.status_code in (200, 201), res.text
        token = res.json()["access_token"]
        auth_rate_limiter._hits.clear()
        rate_limiter._hits.clear()
        return {"Authorization": f"Bearer {token}"}


@pytest.fixture()
def client(primary_auth_headers: dict[str, str]) -> Generator[TestClient, None, None]:
    with TestClient(app) as c:
        c.headers.update(primary_auth_headers)
        yield c


@pytest.fixture()
def anon_client() -> Generator[TestClient, None, None]:
    with TestClient(app) as c:
        yield c
