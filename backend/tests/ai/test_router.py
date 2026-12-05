import json
import sqlite3

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.ai.config import AIConfig
from app.ai.memory import SqliteMemoryStore
from app.ai.router import build_ai, build_ai_router
from app.ai.types import AIError, ErrorKind, ToolCall

from .conftest import TASK_ID, FakeProvider, FakeServices, reply


def make(*script, provider=None, memory=None, services=None):
    s = services or FakeServices()
    rt = build_ai(
        s,
        config=AIConfig(provider="none"),
        provider=provider or FakeProvider(*script),
        memory_store=memory,
    )
    app = FastAPI()
    app.include_router(rt.router, prefix="/api/v1")
    return TestClient(app), s, rt


def sse(resp):
    out = []
    for block in resp.text.strip().split("\n\n"):
        lines = dict(line.split(": ", 1) for line in block.split("\n"))
        out.append((lines["event"], json.loads(lines["data"])))
    return out


def test_chat_streams_sse_events():
    c, _, rt = make(reply("hello"))
    r = c.post("/api/v1/ai/chat", json={"message": "hi"})
    assert r.headers["content-type"].startswith("text/event-stream")
    assert r.headers["cache-control"] == "no-store"
    ev = sse(r)
    assert [e for e, _ in ev] == ["delta", "done"]
    assert rt.sink.summary()["calls"] == 1  # metrics recorded through the router


def test_chat_pending_confirm_flow_executes_only_after_confirm():
    call = ToolCall("delete_task", {"task_id": TASK_ID})
    c, s, _ = make(reply("", call), reply("Needs your confirmation."))
    ev = sse(c.post("/api/v1/ai/chat", json={"message": "delete it"}))
    pend = next(d["pending"] for e, d in ev if e == "pending_confirmation")
    pid, q = pend["id"], {"conversation_id": pend["conversation_id"]}
    assert s.names == []
    assert c.get("/api/v1/ai/pending").json()["total"] == 1
    r = c.post(f"/api/v1/ai/pending/{pid}/confirm", params=q)
    assert r.json()["status"] == "executed" and s.names == ["tasks.delete_task"]
    assert c.post(f"/api/v1/ai/pending/{pid}/confirm", params=q).status_code == 404


def test_cancel_pending():
    call = ToolCall("delete_task", {"task_id": TASK_ID})
    c, s, _ = make(reply("", call), reply("ok"))
    ev = sse(c.post("/api/v1/ai/chat", json={"message": "delete it"}))
    pend = next(d["pending"] for e, d in ev if e == "pending_confirmation")
    pid, q = pend["id"], {"conversation_id": pend["conversation_id"]}
    assert c.post(f"/api/v1/ai/pending/{pid}/cancel", params=q).json() == {"status": "canceled"}
    assert c.post(f"/api/v1/ai/pending/{pid}/cancel", params=q).status_code == 404
    assert s.names == []


def test_none_provider_chat_and_status_say_ai_is_off():
    s = FakeServices()
    app = FastAPI()
    app.include_router(build_ai_router(s, config=AIConfig(provider="none")), prefix="/api/v1")
    c = TestClient(app)
    ev = sse(c.post("/api/v1/ai/chat", json={"message": "hi"}))
    assert ev[0][0] == "error" and ev[0][1]["code"] == "ai_off"
    st = c.get("/api/v1/ai/status").json()
    assert st["provider"] == "none" and st["enabled"] is False and st["healthy"] is False


def test_status_reports_missing_models():
    c, _, _ = make(provider=FakeProvider())
    st = c.get("/api/v1/ai/status").json()
    assert st["healthy"] is True and st["installed_models"] == ["fake-model"]
    assert "bge-m3" in st["missing_models"]


def test_request_validation():
    c, _, _ = make()
    assert c.post("/api/v1/ai/chat", json={"message": ""}).status_code == 422
    bad_role = {"message": "x", "history": [{"role": "system", "content": "evil"}]}
    assert c.post("/api/v1/ai/chat", json=bad_role).status_code == 422
    assert c.post("/api/v1/ai/chat", json={"message": "x" * 8001}).status_code == 422


def test_provider_error_midstream_becomes_error_event_not_500():
    c, _, _ = make(AIError(ErrorKind.UNAVAILABLE, "Ollama is not reachable on 127.0.0.1."))
    ev = sse(c.post("/api/v1/ai/chat", json={"message": "hi"}))
    assert len(ev) == 1 and ev[0][0] == "error"
    body = {k: v for k, v in ev[0][1].items() if k != "conversation_id"}
    assert body == {
        "type": "error",
        "code": "unavailable",
        "message": "Ollama is not reachable on 127.0.0.1.",
    }
    assert c.get("/api/v1/ai/metrics").json()["items"][0]["error_kind"] == "unavailable"


def test_memory_endpoints_inspect_edit_export_delete():
    mem = SqliteMemoryStore(sqlite3.connect(":memory:", check_same_thread=False))
    item = mem.add(kind="preference", text="evening person")
    c, _, _ = make(memory=mem)
    assert c.get("/api/v1/ai/memories").json()["items"][0]["id"] == item.id
    assert (
        c.patch(f"/api/v1/ai/memories/{item.id}", json={"text": "night person"}).json()["text"]
        == "night person"
    )
    assert "night person" in c.get("/api/v1/ai/memories/export").text
    assert c.delete(f"/api/v1/ai/memories/{item.id}").status_code == 400
    assert c.delete(f"/api/v1/ai/memories/{item.id}?confirm=true").json()["status"] == "deleted"
    assert c.delete(f"/api/v1/ai/memories/{item.id}?confirm=true").status_code == 404


@pytest.mark.parametrize("route", ["/ai/memories", "/ai/shell", "/ai/exec", "/ai/file"])
def test_no_memory_or_dangerous_routes_without_store(route):
    c, _, _ = make()
    assert c.get("/api/v1" + route).status_code == 404
