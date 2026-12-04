import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError
from util import P

from app.config import Settings
from app.main import create_app


def test_health_needs_no_token_and_reports_no_ai(raw_client):
    r = raw_client.get(f"{P}/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok" and body["ai"] == "not_connected" and body["database"] == "ok"


def test_missing_or_wrong_token_is_401(raw_client, client):
    r = raw_client.get(f"{P}/tasks", headers={"X-Time-Manger-Client": "web"})
    assert r.status_code == 401 and r.json()["error"]["code"] == "unauthorized"
    r = raw_client.get(
        f"{P}/tasks", headers={"Authorization": "Bearer nope", "X-Time-Manger-Client": "web"}
    )
    assert r.status_code == 401
    assert raw_client.get(f"{P}/audit").status_code == 401
    assert raw_client.get("/api/v1/openapi.json").status_code in (401, 404)


def test_client_header_required(settings, clock):
    app = create_app(settings, clock)
    with TestClient(app, base_url="http://127.0.0.1:8000") as c:
        auth = {"Authorization": f"Bearer {app.state.session_token}"}
        r = c.get(f"{P}/tasks", headers=auth)
        assert r.status_code == 403 and r.json()["error"]["code"] == "client_header_required"


def test_wrong_host_rejected(client):
    for host in ("evil.example", "127.0.0.1:9999", "127.0.0.1", "localhost:8000.evil.com"):
        r = client.get(f"{P}/health", headers={"Host": host})
        assert r.status_code == 400, host
    assert client.get(f"{P}/health", headers={"Host": "localhost:8000"}).status_code == 200


def test_foreign_origin_rejected(client):
    r = client.get(f"{P}/tasks", headers={"Origin": "https://evil.example"})
    assert r.status_code == 403 and r.json()["error"]["code"] == "origin_not_allowed"
    assert client.get(f"{P}/tasks", headers={"Origin": "null"}).status_code == 403
    ok = client.get(f"{P}/tasks", headers={"Origin": "http://127.0.0.1:5173"})
    assert ok.status_code == 200
    assert ok.headers["access-control-allow-origin"] == "http://127.0.0.1:5173"


def test_cors_preflight_only_for_allowed_origins(raw_client):
    pre = {
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "authorization,x-time-manger-client,content-type",
    }
    r = raw_client.options(f"{P}/tasks", headers={**pre, "Origin": "http://localhost:5173"})
    assert r.status_code == 200
    assert r.headers["access-control-allow-origin"] == "http://localhost:5173"
    assert (
        raw_client.options(
            f"{P}/tasks", headers={**pre, "Origin": "https://evil.example"}
        ).status_code
        == 403
    )


def test_naive_datetime_rejected(client):
    r = client.post(f"{P}/tasks", json={"title": "x", "deadline_at": "2026-06-20T10:00:00"})
    assert r.status_code == 422
    r = client.get(
        f"{P}/calendar", params={"start": "2026-06-10T00:00:00", "end": "2026-06-11T00:00:00Z"}
    )
    assert r.status_code == 422


def test_oversized_body_is_413(client):
    big = '{"title":"x","body":"' + "a" * 1_100_000 + '"}'
    r = client.post(f"{P}/notes", content=big, headers={"Content-Type": "application/json"})
    assert r.status_code == 413 and r.json()["error"]["code"] == "payload_too_large"


def test_oversized_chunked_body_is_413(client):
    def gen():
        for _ in range(12):
            yield b"a" * 100_000

    r = client.post(f"{P}/notes", content=gen(), headers={"Content-Type": "application/json"})
    assert r.status_code == 413


def test_bind_host_must_be_loopback(tmp_path):
    with pytest.raises(ValidationError):
        Settings(data_dir=tmp_path, host="0.0.0.0")  # noqa: S104
    assert Settings(data_dir=tmp_path, host="0.0.0.0", allow_remote=True).host == "0.0.0.0"  # noqa: S104
    assert (
        Settings(data_dir=tmp_path).host == "127.0.0.1" and Settings(data_dir=tmp_path).port == 8000
    )


def test_token_file_written_and_not_exposed(settings, clock):
    app = create_app(settings, clock)
    with TestClient(app, base_url="http://127.0.0.1:8000") as c:
        token = settings.token_path.read_text(encoding="ascii")
        assert token == app.state.session_token and len(token) >= 40
        assert token not in c.get(f"{P}/health").text
    app2 = create_app(settings, clock)
    assert app2.state.session_token != token  # fresh per start


def test_db_uses_wal_and_foreign_keys(client):
    from sqlalchemy import text

    with client.app.state.engine.connect() as conn:
        assert conn.execute(text("PRAGMA journal_mode")).scalar() == "wal"
        assert conn.execute(text("PRAGMA foreign_keys")).scalar() == 1
