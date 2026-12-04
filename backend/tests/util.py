from typing import Any

P = "/api/v1"


def mk_task(client, **kw: Any) -> dict:
    body = {"title": "Write report", **kw}
    r = client.post(f"{P}/tasks", json=body)
    assert r.status_code == 201, r.text
    return r.json()


def mk_event(client, start: str, end: str, **kw: Any) -> dict:
    r = client.post(
        f"{P}/events", json={"title": "Lecture", "start_at": start, "end_at": end, **kw}
    )
    assert r.status_code == 201, r.text
    return r.json()


def mk_session(client, task_id: str, start: str, end: str, **kw: Any):
    return client.post(
        f"{P}/work-sessions", json={"task_id": task_id, "start_at": start, "end_at": end, **kw}
    )
