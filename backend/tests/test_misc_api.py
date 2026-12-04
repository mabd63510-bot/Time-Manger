from util import P, mk_task


def test_preferences_defaults_and_validation(client):
    p = client.get(f"{P}/preferences").json()
    assert p["timezone"] == "UTC" and p["default_slot_minutes"] == 30 and p["locale"] == "en"
    r = client.patch(f"{P}/preferences", json={"locale": "he", "default_slot_minutes": 15})
    assert r.status_code == 200 and r.json()["locale"] == "he"
    for bad in (
        {"timezone": "Mars/Base"}, {"default_slot_minutes": 20}, {"locale": "fr"},
        {"work_start": "9:00"}, {"work_days": [0]}, {"buffer_minutes": -1}, {"timezone": None},
    ):  # fmt: skip
        assert client.patch(f"{P}/preferences", json=bad).status_code == 422, bad
    r = client.patch(f"{P}/preferences", json={"work_start": "18:00", "work_end": "17:00"})
    assert r.status_code == 422
    assert client.get(f"{P}/preferences").json()["locale"] == "he"


def test_profile(client):
    r = client.patch(f"{P}/profile", json={"display_name": "Sam Example"})
    assert (
        r.status_code == 200 and client.get(f"{P}/profile").json()["display_name"] == "Sam Example"
    )


def test_readonly_lists_are_empty(client):
    for name in ("documents", "sources", "inbox", "memories", "conversations"):
        r = client.get(f"{P}/{name}")
        assert r.status_code == 200 and r.json() == {"items": [], "total": 0}, name


def test_audit_read_and_sync_log(client):
    t = mk_task(client)
    audit = client.get(f"{P}/audit").json()
    assert audit["total"] >= 1 and audit["items"][0]["entity"] == "task"
    assert audit["items"][0]["actor"] == "user"
    assert client.get(f"{P}/audit", params={"actor": "system"}).json()["total"] == 0
    from sqlalchemy import text

    with client.app.state.engine.connect() as conn:
        row = conn.execute(
            text("select op, version, device_id from sync_records where entity_id=:i"),
            {"i": t["id"]},
        ).one()
    assert tuple(row) == ("create", 1, "local")


def test_error_format_and_404(client):
    r = client.get(f"{P}/tasks/does-not-exist")
    assert r.status_code == 404
    assert set(r.json()["error"]) == {"code", "message", "details"}


def test_openapi_lists_endpoints(client):
    paths = set(client.app.openapi()["paths"])
    for p in ("/api/v1/tasks", "/api/v1/tasks/{task_id}/transition", "/api/v1/work-sessions",
              "/api/v1/events", "/api/v1/notes", "/api/v1/calendar", "/api/v1/availability",
              "/api/v1/availability/find", "/api/v1/health", "/api/v1/audit"):  # fmt: skip
        assert p in paths, p
