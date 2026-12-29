from __future__ import annotations

from pathlib import Path
from fastapi.testclient import TestClient

from app.core.rate_limit import auth_rate_limiter, rate_limiter
from app.db.models import User
from app.db.session import SessionLocal
from app.main import app


def _register(client: TestClient, email: str, password: str = "ValidPass123", name: str = "User") -> dict:
    auth_rate_limiter._hits.clear()
    res = client.post(
        "/api/auth/register",
        json={"email": email, "display_name": name, "password": password},
    )
    assert res.status_code == 201, res.text
    return res.json()


def test_anonymous_requests_rejected_and_health_is_minimal(anon_client: TestClient) -> None:
    # Public health stays minimal without leaking stack internals
    h = anon_client.get("/api/health")
    assert h.status_code == 200
    assert h.json() == {"status": "ok", "app": "FileSaathi"}

    protected_gets = [
        "/api/health/details",
        "/api/documents",
        "/api/chat/conversations",
        "/api/intelligence/dashboard",
        "/api/exports/history",
        "/api/settings",
        "/api/auth/me",
    ]
    for path in protected_gets:
        r = anon_client.get(path)
        assert r.status_code == 401, f"Expected 401 on {path}, got {r.status_code}"

    protected_posts = [
        ("/api/chat/conversations", {"title": "Anon"}),
        ("/api/intelligence/summarize", {"document_ids": ["d1"]}),
        ("/api/exports/generate", {"title": "T", "format": "md", "content": "x"}),
    ]
    for path, body in protected_posts:
        r = anon_client.post(path, json=body)
        assert r.status_code == 401, f"Expected 401 on POST {path}, got {r.status_code}"


def test_password_policy_argon2id_storage_and_cookie_csrf_lifecycle() -> None:
    auth_rate_limiter._hits.clear()
    rate_limiter._hits.clear()

    with TestClient(app) as c:
        # Weak password policy rejections
        for bad_pw in ("short1A", "alllowercase123", "ALLUPPERCASE123", "NoDigitsHere"):
            bad = c.post(
                "/api/auth/register",
                json={"email": "policy_check@example.com", "display_name": "P", "password": bad_pw},
            )
            assert bad.status_code == 422

        reg = _register(c, "cookie_flow@example.com", "StrongPass99", "Cookie Tester")
        user_id = reg["user"]["id"]
        refresh_1 = reg["refresh_token"]
        access_1 = reg["access_token"]
        assert "knowvia_access_token" in c.cookies
        assert "knowvia_csrf" in c.cookies

        # Password stored as Argon2id hash, never plaintext
        with SessionLocal() as db:
            row = db.get(User, user_id)
            assert row is not None
            assert row.password_hash.startswith("$argon2id$")
            assert "StrongPass99" not in row.password_hash

        # Unknown email / wrong password rejected cleanly
        bad_login = c.post(
            "/api/auth/login",
            json={"email": "nobody@example.com", "password": "StrongPass99"},
        )
        assert bad_login.status_code == 401

        # Cookie auth: GET succeeds, unsafe POST without X-CSRF-Token returns 403
        me_res = c.get("/api/auth/me")
        assert me_res.status_code == 200
        assert me_res.json()["email"] == "cookie_flow@example.com"

        no_csrf = c.post("/api/chat/conversations", json={"title": "CSRF Check"})
        assert no_csrf.status_code == 403
        assert "CSRF" in no_csrf.json()["detail"]

        csrf_val = c.cookies.get("knowvia_csrf")
        with_csrf = c.post(
            "/api/chat/conversations",
            json={"title": "Allowed CSRF"},
            headers={"X-CSRF-Token": csrf_val},
        )
        assert with_csrf.status_code == 200
        conv_id = with_csrf.json()["id"]

        # Refresh token rotation revokes old refresh token
        ref_res = c.post("/api/auth/refresh", json={"refresh_token": refresh_1})
        assert ref_res.status_code == 200
        refresh_2 = ref_res.json()["refresh_token"]
        assert refresh_2 != refresh_1

        reuse_old = c.post("/api/auth/refresh", json={"refresh_token": refresh_1})
        assert reuse_old.status_code == 401

        # Logout with logout_all=true increments token_version and invalidates prior Bearer tokens
        out = c.post("/api/auth/logout?logout_all=true", json={"refresh_token": refresh_2})
        assert out.status_code == 200

        with TestClient(app) as stale_client:
            stale = stale_client.get(f"/api/chat/conversations/{conv_id}/messages", headers={"Authorization": f"Bearer {access_1}"})
            assert stale.status_code == 401
            tampered = stale_client.get("/api/auth/me", headers={"Authorization": f"Bearer {access_1}tampered"})
            assert tampered.status_code == 401


def test_cross_user_idor_isolation_across_all_resources() -> None:
    auth_rate_limiter._hits.clear()
    rate_limiter._hits.clear()

    with TestClient(app) as user_a, TestClient(app) as user_b:
        reg_a = _register(user_a, "owner_a@example.com", "OwnerPass123", "Owner A")
        reg_b = _register(user_b, "attacker_b@example.com", "AttackPass123", "User B")
        hdr_a = {"Authorization": f"Bearer {reg_a['access_token']}"}
        hdr_b = {"Authorization": f"Bearer {reg_b['access_token']}"}

        # User A uploads 2 documents, creates conversation + question, export, custom setting
        up = user_a.post(
            "/api/documents/upload",
            files=[
                ("files", ("a_doc1.md", b"# Secret A\nQuarterly capex budget is $4.2M.", "text/markdown")),
                ("files", ("a_doc2.md", b"# Secret A2\nVendor retention window is 14 days.", "text/markdown")),
            ],
            data={"sync": "true"},
            headers=hdr_a,
        )
        assert up.status_code == 200
        doc_a1 = up.json()["uploaded"][0]["document"]["id"]
        doc_a2 = up.json()["uploaded"][1]["document"]["id"]

        conv = user_a.post(
            "/api/chat/conversations",
            json={"title": "A Private Chat", "document_ids": [doc_a1]},
            headers=hdr_a,
        )
        assert conv.status_code == 200
        conv_a = conv.json()["id"]

        exp = user_a.post(
            "/api/exports/generate",
            json={"title": "A Confidential Export", "format": "md", "content": "Capex $4.2M"},
            headers=hdr_a,
        )
        assert exp.status_code == 200
        exp_a = exp.json()["id"]

        # User B lists own resources -> sees zero of A's items
        assert user_b.get("/api/documents", headers=hdr_b).json()["total"] == 0
        assert user_b.get("/api/chat/conversations", headers=hdr_b).json() == []
        assert user_b.get("/api/exports/history", headers=hdr_b).json() == []
        assert user_b.get("/api/intelligence/dashboard", headers=hdr_b).json()["stats"]["total_documents"] == 0

        # User B direct IDOR probes against User A IDs must ALL return 404
        assert user_b.get(f"/api/documents/{doc_a1}", headers=hdr_b).status_code == 404
        assert user_b.get(f"/api/documents/{doc_a1}/content", headers=hdr_b).status_code == 404
        assert user_b.get(f"/api/documents/{doc_a1}/file", headers=hdr_b).status_code == 404
        assert user_b.post(f"/api/documents/{doc_a1}/reindex", json={}, headers=hdr_b).status_code == 404
        assert user_b.delete(f"/api/documents/{doc_a1}", headers=hdr_b).status_code == 404
        assert user_b.get(f"/api/intelligence/analytics/{doc_a1}", headers=hdr_b).status_code == 404

        assert user_b.post("/api/intelligence/summarize", json={"document_ids": [doc_a1]}, headers=hdr_b).status_code == 404
        assert user_b.post("/api/intelligence/explain", json={"document_id": doc_a1}, headers=hdr_b).status_code == 404
        assert user_b.post("/api/intelligence/extract", json={"document_id": doc_a1}, headers=hdr_b).status_code == 404
        assert user_b.post("/api/intelligence/compare", json={"document_ids": [doc_a1, doc_a2]}, headers=hdr_b).status_code == 404
        assert user_b.post("/api/intelligence/study", json={"document_ids": [doc_a1]}, headers=hdr_b).status_code == 404

        assert user_b.post("/api/chat/conversations", json={"title": "Hijack", "document_ids": [doc_a1]}, headers=hdr_b).status_code == 404
        assert user_b.get(f"/api/chat/conversations/{conv_a}/messages", headers=hdr_b).status_code == 404
        assert user_b.get(f"/api/chat/conversations/{conv_a}/suggestions", headers=hdr_b).status_code == 404
        assert user_b.patch(f"/api/chat/conversations/{conv_a}", json={"title": "X"}, headers=hdr_b).status_code == 404
        assert user_b.post(f"/api/chat/conversations/{conv_a}/ask", json={"query": "capex"}, headers=hdr_b).status_code == 404
        assert user_b.delete(f"/api/chat/conversations/{conv_a}", headers=hdr_b).status_code == 404

        assert user_b.get(f"/api/exports/{exp_a}/download", headers=hdr_b).status_code == 404
        assert user_b.delete(f"/api/exports/{exp_a}", headers=hdr_b).status_code == 404

        # Role-gated maintenance routes reject non-admin with 403
        assert user_b.post("/api/health/maintenance/backup", headers=hdr_b).status_code == 403
        assert user_b.post("/api/health/maintenance/rebuild-indexes", headers=hdr_b).status_code == 403


def test_no_default_user_id_in_routes_or_intelligence_service() -> None:
    app_root = Path(__file__).resolve().parents[1] / "app"
    for folder in (app_root / "api" / "routes", app_root / "services" / "intelligence"):
        for py in folder.glob("*.py"):
            assert "DEFAULT_USER_ID" not in py.read_text(encoding="utf-8"), f"Found DEFAULT_USER_ID in {py}"


def test_cookie_logout_requires_csrf_token() -> None:
    """Issue K: Cookie-authenticated POST /api/auth/logout must enforce CSRF protection."""
    auth_rate_limiter._hits.clear()
    rate_limiter._hits.clear()
    with TestClient(app) as c:
        _register(c, "logout_csrf@example.com", "StrongPass99", "Logout Tester")
        assert "knowvia_refresh_token" in c.cookies
        bad = c.post("/api/auth/logout?logout_all=true")
        assert bad.status_code == 403
        assert "CSRF" in bad.json()["detail"]

        csrf = c.cookies.get("knowvia_csrf")
        ok = c.post("/api/auth/logout?logout_all=true", headers={"X-CSRF-Token": csrf})
        assert ok.status_code == 200
        assert ok.json()["logged_out"] is True
