"""Security-review fixes: ACL, forwarded host, websockets, recurrence DoS, audit privacy."""

import logging
import os
import subprocess
import sys
import time
from datetime import UTC, datetime

import pytest
from conftest import make_client
from sqlalchemy import text
from sqlalchemy.orm import Session
from starlette.websockets import WebSocketDisconnect
from util import P, mk_event, mk_session, mk_task

from app.config import Settings, default_data_dir
from app.db.models import CalendarEvent
from app.domain.errors import InvalidRecurrence
from app.domain.recurrence import expand_occurrences, validate_rrule
from app.main import create_app
from app.security.acl import (
    DataDirPermissionError,
    secure_data_dir,
    verify_windows_acl,
    windows_principals,
)
from app.security.logging import RedactionFilter

# ---- HIGH-1: data directory protection ------------------------------------------------------


def test_default_data_dir_is_per_user_not_repo():
    d = default_data_dir()
    assert d.name == "TimeManger" and ".data" not in d.parts
    assert Settings().enforce_acl is True


@pytest.mark.skipif(sys.platform != "win32", reason="Windows ACL")
def test_windows_acl_applied_and_verified(tmp_path):
    target = tmp_path / "acl-data"
    secure_data_dir(target)
    me = f"{os.environ['USERDOMAIN']}\\{os.environ['USERNAME']}".lower()
    assert windows_principals(target) <= {me, "nt authority\\system", "system"}
    assert me in windows_principals(target)
    verify_windows_acl(target)  # does not raise


@pytest.mark.skipif(sys.platform != "win32", reason="Windows ACL")
def test_windows_refuses_dir_with_broader_access(tmp_path, clock):
    target = tmp_path / "broad"
    target.mkdir()
    subprocess.run(  # noqa: S603
        [r"C:\Windows\System32\icacls.exe", str(target), "/grant", "*S-1-1-0:(OI)(CI)R"],
        check=True, capture_output=True,
    )  # fmt: skip
    with pytest.raises(DataDirPermissionError):
        create_app(Settings(data_dir=target, enforce_acl=True), clock)


@pytest.mark.skipif(sys.platform == "win32", reason="POSIX modes")
def test_posix_dir_and_token_modes(tmp_path):
    from app.security.token import write_token_file

    secure_data_dir(tmp_path / "d")
    assert (tmp_path / "d").stat().st_mode & 0o077 == 0
    write_token_file(tmp_path / "d" / "t", "x")
    assert (tmp_path / "d" / "t").stat().st_mode & 0o077 == 0


# ---- HIGH-2: forwarded host / websockets ----------------------------------------------------


def test_forwarded_host_allow_list(client):
    r = client.get(f"{P}/health", headers={"X-Forwarded-Host": "evil.example"})
    assert r.status_code == 400 and r.json()["error"]["code"] == "invalid_forwarded_host"
    r = client.get(f"{P}/tasks", headers={"X-Forwarded-Host": "127.0.0.1:5173, evil.example"})
    assert r.status_code == 400
    assert (
        client.get(f"{P}/tasks", headers={"X-Forwarded-Host": "localhost:5173"}).status_code == 200
    )
    assert (
        client.get(f"{P}/tasks", headers={"X-Forwarded-Host": "127.0.0.1:5173"}).status_code == 200
    )


def test_forwarded_host_setting_is_configurable(tmp_path, clock):
    s = Settings(data_dir=tmp_path, enforce_acl=False, allowed_forwarded_hosts="dev.local:3000")
    assert s.forwarded_hosts == {"dev.local:3000"}


@pytest.mark.parametrize("path", ["/api/v1/health", "/api/v1/tasks", "/ws"])
def test_websocket_scopes_rejected(client, path):
    with pytest.raises(WebSocketDisconnect) as exc, client.websocket_connect(path):
        pass
    assert exc.value.code == 1008


# ---- MEDIUM: recurrence / DoS ---------------------------------------------------------------

START = datetime(2026, 1, 5, 7, 0, tzinfo=UTC)
END = datetime(2026, 1, 5, 8, 0, tzinfo=UTC)


def timed(fn, *args, **kwargs):
    t0 = time.perf_counter()
    try:
        return fn(*args, **kwargs)
    finally:
        assert time.perf_counter() - t0 < 1.0, "adversarial rule took >= 1 s"


@pytest.mark.parametrize(
    "rule",
    [
        "FREQ=DAILY;BYMONTH=2;BYMONTHDAY=30",
        "FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=31",
        "FREQ=MONTHLY;BYMONTH=4;BYMONTHDAY=31",
        "FREQ=WEEKLY;BYMONTH=2;BYMONTHDAY=30",
        "FREQ=DAILY;BYYEARDAY=400",
        "FREQ=DAILY;COUNT=99999999999",
        "FREQ=DAILY;UNTIL=20000101T000000Z",
        "FREQ=DAILY;UNTIL=00010101",
    ],
)
def test_adversarial_rules_rejected_fast(rule):
    with pytest.raises(InvalidRecurrence):
        timed(validate_rrule, rule, zone_name="Asia/Jerusalem", dtstart=START)


def test_far_until_is_clamped_and_cheap():
    rule = "FREQ=DAILY;UNTIL=99991231T235959Z"
    timed(validate_rrule, rule, zone_name="Asia/Jerusalem", dtstart=START)
    occ = timed(
        expand_occurrences, rule, START, END, "Asia/Jerusalem",
        datetime(2026, 2, 1, tzinfo=UTC), datetime(2026, 2, 8, tzinfo=UTC),
    )  # fmt: skip
    assert len(occ) == 7
    # beyond the 2200 clamp nothing is produced
    assert timed(
        expand_occurrences, rule, START, END, "UTC",
        datetime(2300, 1, 1, tzinfo=UTC), datetime(2300, 1, 8, tzinfo=UTC),
    ) == []  # fmt: skip


def test_finished_series_is_not_scanned():
    rule = "FREQ=DAILY;BYMONTH=1;UNTIL=20260131T000000Z"
    out = timed(
        expand_occurrences, rule, START, END, "UTC",
        datetime(2090, 6, 1, tzinfo=UTC), datetime(2090, 7, 1, tzinfo=UTC),
    )  # fmt: skip
    assert out == []


def test_ancient_dtstart_queried_far_later_fails_fast():
    old = datetime(1, 1, 1, 9, 0, tzinfo=UTC)
    with pytest.raises(InvalidRecurrence):
        timed(
            expand_occurrences, "FREQ=DAILY", old, old.replace(hour=10), "UTC",
            datetime(9000, 1, 1, tzinfo=UTC), datetime(9000, 1, 8, tzinfo=UTC),
        )  # fmt: skip
    with pytest.raises(InvalidRecurrence):  # offset conversion overflow
        timed(
            expand_occurrences, "FREQ=DAILY", old, old.replace(hour=10), "America/New_York",
            datetime(2026, 1, 1, tzinfo=UTC), datetime(2026, 1, 8, tzinfo=UTC),
        )  # fmt: skip


def test_legit_long_span_daily_is_fast():
    start = datetime(1970, 1, 1, 9, tzinfo=UTC)
    occ = timed(
        expand_occurrences, "FREQ=DAILY", start, start.replace(hour=10), "Asia/Jerusalem",
        datetime(2199, 12, 1, tzinfo=UTC), datetime(2199, 12, 4, tzinfo=UTC),
    )  # fmt: skip
    assert len(occ) == 3


def test_api_rejects_adversarial_and_out_of_range(client):
    base = {"title": "x", "start_at": "2026-01-05T07:00:00Z", "end_at": "2026-01-05T08:00:00Z"}
    for rule in ("FREQ=DAILY;BYMONTH=2;BYMONTHDAY=30", "FREQ=DAILY;UNTIL=00010101"):
        t0 = time.perf_counter()
        r = client.post(f"{P}/events", json={**base, "recurrence_rule": rule})
        assert r.status_code == 422 and time.perf_counter() - t0 < 1.5, rule
    for bad in ("0001-01-01T00:00:00Z", "9999-12-31T23:59:59Z", "1969-12-31T23:59:59Z"):
        assert client.post(f"{P}/events", json={**base, "start_at": bad}).status_code == 422
        assert client.post(f"{P}/tasks", json={"title": "x", "deadline_at": bad}).status_code == 422
        r = client.get(f"{P}/calendar", params={"start": bad, "end": "2026-01-01T00:00:00Z"})
        assert r.status_code == 422
    r = client.post(f"{P}/tasks", json={"title": "x", "deadline_at": "2026-06-20T10:00:00Z",
        "recurrence_rule": "FREQ=DAILY;BYMONTH=2;BYMONTHDAY=30"})  # fmt: skip
    assert r.status_code == 422


def test_bad_stored_recurrence_does_not_break_other_events(client):
    good = mk_event(client, "2026-06-15T10:00:00Z", "2026-06-15T11:00:00Z")
    now = datetime(2026, 6, 1, tzinfo=UTC)
    with Session(client.app.state.engine) as s:
        ws_id = client.app.state.workspace_id
        s.add(
            CalendarEvent(
                workspace_id=ws_id,
                title="bad",
                start_at=now,
                end_at=now.replace(hour=1),
                recurrence_rule="FREQ=DAILY;BYMONTH=2;BYMONTHDAY=30",
                timezone="UTC",
                created_at=now,
                updated_at=now,
            )  # fmt: skip
        )
        s.add(
            CalendarEvent(
                workspace_id=ws_id,
                title="ancient",
                start_at=datetime(1, 1, 1, 12, tzinfo=UTC),
                end_at=datetime(1, 1, 1, 13, tzinfo=UTC),
                recurrence_rule="FREQ=DAILY",
                timezone="America/New_York",
                created_at=now,
                updated_at=now,
            )  # fmt: skip
        )
        s.commit()
    t0 = time.perf_counter()
    r = client.get(
        f"{P}/events/occurrences",
        params={"start": "2026-06-14T00:00:00Z", "end": "2026-06-20T00:00:00Z"},
    )
    assert r.status_code == 200 and time.perf_counter() - t0 < 1.5
    assert [o["event_id"] for o in r.json()] == [good["id"]]


# ---- MEDIUM: audit privacy and deletion -----------------------------------------------------


def test_audit_never_contains_free_text(client):
    secrets_ = [
        "SECRET-TITLE",
        "SECRET-DESC",
        "SECRET-LOC",
        "SECRET-NAME",
        "SECRET-FOLDER",
        "SECRET-TAG",
    ]
    t = mk_task(client, title=secrets_[0], description=secrets_[1])
    client.patch(f"{P}/tasks/{t['id']}", json={"title": "SECRET-TITLE-2"})
    mk_event(
        client,
        "2026-06-15T10:00:00Z",
        "2026-06-15T11:00:00Z",
        title="SECRET-T3",
        location=secrets_[2],
    )
    client.patch(f"{P}/profile", json={"display_name": secrets_[3]})
    client.post(
        f"{P}/notes", json={"title": "SECRET-N", "folder": secrets_[4], "tags": [secrets_[5]]}
    )
    audit = client.get(f"{P}/audit", params={"limit": 500}).text
    assert "SECRET" not in audit
    items = client.get(f"{P}/audit", params={"entity": "task"}).json()["items"]
    created = next(i for i in items if i["action"] == "task.create")
    title = created["after"]["title"]
    assert set(title) == {"chars", "sha256"} and title["chars"] == len("SECRET-TITLE")


def test_deleted_note_leaves_no_bytes_in_db_or_wal(client, settings):
    marker = "ZZUNIQUE-BODY-MARKER-ZZ"
    n = client.post(f"{P}/notes", json={"title": "t", "body": f"{marker} " * 20}).json()
    assert client.delete(f"{P}/notes/{n['id']}?confirm=true").status_code == 204
    for suffix in ("", "-wal"):
        path = settings.db_path.with_name(settings.db_path.name + suffix)
        if path.exists():
            assert marker.encode() not in path.read_bytes(), suffix


def test_secure_delete_and_hidden_parameters(client):
    with client.app.state.engine.connect() as conn:
        assert conn.execute(text("PRAGMA secure_delete")).scalar() == 1
    assert client.app.state.engine.hide_parameters is True


def test_cascaded_session_deletes_are_audited_individually(client):
    t = mk_task(client)
    ids = [
        mk_session(client, t["id"], f"2026-06-1{d}T08:00:00Z", f"2026-06-1{d}T09:00:00Z").json()[
            "id"
        ]
        for d in (1, 2)
    ]
    assert client.delete(f"{P}/tasks/{t['id']}?confirm=true").status_code == 204
    deleted = {
        a["entity_id"]
        for a in client.get(f"{P}/audit", params={"entity": "work_session"}).json()["items"]
        if a["action"] == "work_session.delete"
    }
    assert deleted == set(ids)


# ---- LOW ------------------------------------------------------------------------------------


def test_log_redaction_filter(settings, clock):
    app = create_app(settings, clock)
    token = app.state.session_token
    logger = logging.getLogger("uvicorn.error")
    records: list[str] = []

    class Capture(logging.Handler):
        def emit(self, record):
            records.append(record.getMessage())

    handler = Capture()
    logger.addHandler(handler)
    try:
        logger.error("header Authorization: Bearer %s and raw %s", "abc.DEF-123", token)
    finally:
        logger.removeHandler(handler)
    assert records and "abc.DEF-123" not in records[0] and token not in records[0]
    assert "[redacted]" in records[0]
    assert RedactionFilter().redact("Bearer xyz") == "Bearer [redacted]"


def test_session_patch_applies_range_rules_on_merged_values(client):
    t = mk_task(client)
    s = mk_session(client, t["id"], "2026-06-12T08:00:00Z", "2026-06-12T09:00:00Z").json()
    r = client.patch(f"{P}/work-sessions/{s['id']}", json={"end_at": "2026-06-13T20:00:00Z"})
    assert r.status_code == 422
    r = client.patch(f"{P}/work-sessions/{s['id']}", json={"start_at": "2026-06-12T10:00:00Z"})
    assert r.status_code == 422  # start now after the unchanged end


def test_pagination_bounds(client):
    assert client.get(f"{P}/tasks", params={"offset": 1_000_001}).status_code == 422
    assert client.get(f"{P}/tasks", params={"limit": 501}).status_code == 422
    assert client.get(f"{P}/notes", params={"offset": 1_000_000}).status_code == 200


def test_data_dir_acl_flag_off_in_tests_only(settings, clock):
    assert settings.enforce_acl is False
    with make_client(settings, clock) as c:
        assert c.get(f"{P}/health").status_code == 200
