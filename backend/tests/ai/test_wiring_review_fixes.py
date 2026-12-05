"""Regression tests for docs/security/2026-12-05-asta-wiring-review.md findings 1-10.

Synthetic data only; no network, no Ollama.
"""

import json
import sqlite3
import struct
import threading
from pathlib import Path

import pytest
from sqlalchemy.orm import Session
from util import P, mk_task

from app.ai.config import AIConfig
from app.ai.extraction import MAX_SOURCE_CHARS
from app.ai.memory import SqliteMemoryStore, estimate_tokens
from app.ai.orchestrator import ChatTurn, Orchestrator
from app.ai.prompts import ImportedText
from app.ai.speech import (
    NoneSTT,
    SpeechConfigError,
    WhisperCppSTT,
    is_silent,
    validate_wav,
    validate_whisper_paths,
)
from app.ai.tools import InMemoryPendingStore, ToolExecutor, build_default_registry
from app.ai.types import ToolCall
from app.asta.runtime import build_stt
from app.config import Settings
from app.errors import Conflict, NotFound
from app.services.base import Ctx
from app.services.inbox_ai import InboxAIService

from .conftest import FakeProvider, FakeServices, _Port, reply
from .test_asta_api import audit, chat, make
from .test_speech import wav

TASK_ID = "11111111-1111-4111-8111-111111111111"


def _executor(services=None, **kw) -> ToolExecutor:
    return ToolExecutor(
        build_default_registry(), services or FakeServices(), InMemoryPendingStore()
    )


# --- finding 1: tool results are counted in the prompt budget ----------------------------------
def test_finding1_eight_large_tool_results_never_overflow_the_context():
    s = FakeServices()
    s.tasks = _Port("tasks", s.rec, {"items": ["T" * 6000]})
    seen: list[list] = []

    def final(msgs):
        seen.append(list(msgs))
        return reply("done")

    calls = [ToolCall("list_tasks", {}) for _ in range(8)]
    cfg = AIConfig(num_ctx=6000)
    ex = _executor(s)
    orch = Orchestrator(FakeProvider(reply("", *calls), final), ex, cfg)
    evs = list(orch.run(ChatTurn("what is pending?")))
    assert evs[-1]["type"] == "done" and evs[-1]["tool_calls"] == 8
    msgs = seen[0]
    tools_tok = estimate_tokens(json.dumps([d.parameters for d in ex.registry.definitions()]))
    total = tools_tok + sum(estimate_tokens(m.content) for m in msgs)
    assert total <= cfg.num_ctx - cfg.num_predict_chat  # nothing would be dropped by Ollama
    assert msgs[0].role == "system" and any(m.content == "what is pending?" for m in msgs)
    tool_msgs = [m for m in msgs if m.role == "tool"]
    assert len(tool_msgs) == 8 and any("truncated" in m.content for m in tool_msgs)


def test_finding1_no_floor_on_the_budget_for_imported_text():
    s = FakeServices()
    base = Orchestrator(FakeProvider(), _executor(s), AIConfig())
    avail0 = base._budget_tokens("", "hi")  # noqa: SLF001
    tight = Orchestrator(FakeProvider(), _executor(s), AIConfig(num_ctx=8192 - avail0 + 100))
    imported = [ImportedText("pdf", "t", "Z" * 12000) for _ in range(5)]
    msgs, _ = tight.build_messages(ChatTurn("hi", imported=imported))
    data = next(m.content for m in msgs if "Reference DATA" in m.content)
    assert data.count("Z") < 5 * 300  # the old 300-character floor per item is gone


# --- finding 2: caps, re-runs, lock owned by the worker ----------------------------------------
def _long_text() -> str:
    line = "Reading notes for the chapter, nothing dated here.\n"
    return line * (int(MAX_SOURCE_CHARS * 3 / len(line)) + 1)


def _service(c, **kw) -> tuple[InboxAIService, Session]:
    st = c.app.state
    s = Session(st.engine, expire_on_commit=False)
    svc = InboxAIService(Ctx(s, st.workspace_id, st.clock), st.asta.provider, st.asta.config, **kw)
    return svc, s


def _import_text(c, text: str) -> str:
    r = c.post(f"{P}/imports/text", json={"kind": "pasted_text", "title": "reading", "text": text})
    assert r.status_code == 201, r.text
    return r.json()["id"]


EMPTY = json.dumps({"proposals": []})


def test_finding2_job_chunk_cap_sets_truncated(settings, clock):
    prov = FakeProvider(*[reply(EMPTY) for _ in range(6)])
    with make(settings, clock, provider=prov) as c:
        job = _import_text(c, _long_text())
        svc, s = _service(c, max_job_chunks=2)
        with s:
            out = svc.extract_job(job)
        assert out.truncated is True and out.chunks == 2 and len(prov.requests) == 2


def test_finding2_wall_clock_deadline_stops_the_job(settings, clock):
    prov = FakeProvider(*[reply(EMPTY) for _ in range(6)])
    ticks = iter([0.0] + [1000.0] * 50)
    with make(settings, clock, provider=prov) as c:
        job = _import_text(c, _long_text())
        svc, s = _service(c, max_job_seconds=10, monotonic=lambda: next(ticks))
        with s:
            out = svc.extract_job(job)
        assert out.truncated is True and out.chunks == 0 and len(prov.requests) == 0


def test_finding2_rerun_skips_finished_items_unless_forced(settings, clock):
    prov = FakeProvider(reply(EMPTY), reply(EMPTY))
    with make(settings, clock, provider=prov) as c:
        job = _import_text(c, "Short reading note without any dates.")
        svc, s = _service(c)
        with s:
            assert svc.extract_job(job).chunks == 1
            assert svc.extract_job(job).items_processed == 0  # nothing repeated
            assert len(prov.requests) == 1
            assert svc.extract_job(job, force=True).chunks == 1
            assert len(prov.requests) == 2


def test_finding2_worker_takes_and_releases_the_lock(settings, clock):
    prov = FakeProvider(reply(EMPTY))
    with make(settings, clock, provider=prov) as c:
        lock = threading.Lock()
        svc, s = _service(c, lock=lock)
        with s:
            with pytest.raises(NotFound):
                svc.extract_job("missing")
            assert lock.acquire(blocking=False)  # released even though the job failed
            with pytest.raises(Conflict):
                svc.extract_job("missing")  # busy: refused without running
            lock.release()


# --- finding 3: confirmation summaries show everything that is stored --------------------------
def test_finding3_summaries_show_all_stored_fields():
    ex = _executor()
    task = ex.run(
        ToolCall(
            "create_task",
            {"title": "Essay", "description": "Chapters 1-3 and the appendix", "category": "Uni"},
        ),
        tainted=True,
    ).pending.summary
    assert "Chapters 1-3" in task and "Uni" in task and "priority medium" in task
    note = ex.run(
        ToolCall("create_note", {"title": "Plan", "body": "Call the landlord", "folder": "Home"}),
        tainted=True,
    ).pending.summary
    assert "Call the landlord" in note and "Home" in note
    event = ex.run(
        ToolCall(
            "create_event",
            {
                "title": "Exam",
                "start_at": "2026-07-02T10:00:00Z",
                "end_at": "2026-07-02T12:00:00Z",
                "location": "Hall B",
                "is_fixed": False,
            },
        ),
        tainted=False,
    ).pending.summary
    assert "Hall B" in event and "flexible" in event
    fixed = ex.run(
        ToolCall(
            "create_event",
            {"title": "Exam", "start_at": "2026-07-02T10:00:00Z", "end_at": "2026-07-02T12:00:00Z"},
        ),
        tainted=False,
    ).pending.summary
    assert "fixed" in fixed


# --- finding 4: confirmed executions link to the pending id ------------------------------------
def test_finding4_executed_and_failed_audit_rows_carry_the_pending_id():
    s = FakeServices()
    ex = _executor(s)
    p = ex.run(ToolCall("create_task", {"title": "x"}), tainted=True).pending
    assert ex.confirm(p.id).status == "executed"
    row = next(r for r in s.audit.records if r["action"] == "asta.tool.executed")
    assert row["detail"]["pending_id"] == p.id and row["detail"]["confirmed"] is True
    s.tasks = _Port("tasks", s.rec, ValueError("boom"))
    p2 = ex.run(ToolCall("create_task", {"title": "y"}), tainted=True).pending
    assert ex.confirm(p2.id).status == "error"
    failed = next(r for r in s.audit.records if r["action"] == "asta.tool.failed")
    assert failed["detail"]["pending_id"] == p2.id


# --- finding 5: memory edits and deletes are audited (ids and counts only) ---------------------
def test_finding5_memory_patch_delete_and_delete_all_are_audited(settings, clock):
    secret = "secret-memory-text"
    call = ToolCall("remember", {"text": secret})
    with make(settings, clock, reply("", call), reply("ok")) as c:
        chat(c, "remember this")
        (item,) = c.get(f"{P}/ai/memories").json()["items"]
        assert (
            c.patch(f"{P}/ai/memories/{item['id']}", json={"text": "other-secret"}).status_code
            == 200
        )
        assert c.delete(f"{P}/ai/memories/{item['id']}?confirm=true").status_code == 200
        assert c.delete(f"{P}/ai/memories?confirm=true").json()["count"] == 0
        rows = {r["action"]: r for r in audit(c) if r["action"].startswith("asta.memory.")}
        assert set(rows) == {
            "asta.memory.updated",
            "asta.memory.deleted",
            "asta.memory.deleted_all",
        }
        assert all(r["actor"] == "user" for r in rows.values())
        assert rows["asta.memory.deleted"]["after"]["memory_id"] == item["id"]
        blob = json.dumps(list(rows.values()))
        assert secret not in blob and "other-secret" not in blob


# --- finding 6: deleted memory text does not linger in the WAL ---------------------------------
def test_finding6_delete_checkpoints_and_truncates_the_wal(tmp_path):
    db = tmp_path / "mem.db"
    conn = sqlite3.connect(db, check_same_thread=False)
    assert conn.execute("PRAGMA journal_mode=WAL").fetchone()[0] == "wal"
    store = SqliteMemoryStore(conn)
    needle = "zebra-unique-needle-text"
    keep = store.add(kind="preference", text=needle, source="t", origin="user")
    store.add(kind="preference", text=needle + "-2", source="t", origin="user")
    wal = Path(str(db) + "-wal")
    assert needle.encode() in wal.read_bytes()  # the insert is in the WAL before deleting
    assert store.delete(keep.id) is True
    assert store.delete_all() == 1
    assert needle.encode() not in wal.read_bytes() if wal.exists() else True
    assert needle.encode() not in db.read_bytes()


# --- finding 7: whisper paths are validated at construction ------------------------------------
def test_finding7_unsafe_whisper_paths_are_refused(tmp_path):
    data = tmp_path / "data"
    outside = tmp_path / "bin"
    good_bin, good_model = outside / "whisper-cli.exe", outside / "model.bin"
    ok = validate_whisper_paths(good_bin, good_model, protected_dir=data, windows=True)
    assert ok == (good_bin.resolve(), good_model.resolve())
    bad = [
        (Path("whisper-cli.exe"), good_model, True),  # relative
        (good_bin, Path("model.bin"), True),  # relative model
        (outside / "run.bat", good_model, True),  # would run through cmd.exe
        (outside / "run.cmd", good_model, True),
        (good_bin, outside / "model.gguf", True),  # not a .bin
        (data / "whisper-cli.exe", good_model, True),  # inside the data dir
        (good_bin, data / "models" / "model.bin", True),
    ]
    for binary, model, windows in bad:
        with pytest.raises(SpeechConfigError):
            validate_whisper_paths(binary, model, protected_dir=data, windows=windows)
    with pytest.raises(SpeechConfigError):
        WhisperCppSTT(outside / "x.exe", outside / "m.gguf", data / "stt-tmp", data_dir=data)


def test_finding7_unsafe_settings_leave_speech_off_and_the_app_running(tmp_path):
    st = Settings(
        data_dir=tmp_path / "d",
        stt_provider="whisper_cpp",
        whisper_bin=tmp_path / "bin" / "whisper-cli.exe",
        whisper_model_path=tmp_path / "bin" / "model.gguf",
        enforce_acl=False,
    )
    stt = build_stt(st)
    assert isinstance(stt, NoneSTT) and ".bin" in str(stt.status()["detail"])


# --- finding 8: /health is static -------------------------------------------------------------
def test_finding8_health_never_probes_the_provider(settings, clock):
    class Boom(FakeProvider):
        def health(self):
            raise AssertionError("/health must not probe the provider")

    with make(settings, clock, provider=Boom()) as c:
        body = c.get(f"{P}/health").json()
        assert body["ai"] == "connected" and body["status"] == "ok"


# --- finding 9: confirmation bound to the conversation; per-conversation rate limit ------------
def test_finding9_pending_action_is_confirmed_only_by_its_conversation():
    s = FakeServices()
    ex = _executor(s)
    p = ex.run(ToolCall("create_task", {"title": "x"}), tainted=True, conversation_id="A").pending
    assert ex.confirm(p.id, "B") is None and ex.confirm(p.id, None) is None
    assert ex.cancel(p.id, "B") is False
    assert [x.id for x in ex.pending.list()] == [p.id]  # a wrong caller consumes nothing
    assert ex.confirm(p.id, "A").status == "executed"


def test_finding9_http_confirm_requires_the_matching_conversation_id(settings, clock):
    with make(settings, clock) as c:
        t = mk_task(c, title="Quarterly essay")
    call = ToolCall("update_task", {"task_id": t["id"], "priority": "urgent"})
    with make(settings, clock, reply("", call), reply("Waiting.")) as c:
        ev = chat(c, "make it urgent")
        (pend,) = [e["pending"] for e in ev if e["type"] == "pending_confirmation"]
        cid = ev[-1]["conversation_id"]
        assert pend["conversation_id"] == cid
        url = f"{P}/ai/pending/{pend['id']}/confirm"
        assert c.post(url).status_code == 404  # no conversation id
        assert c.post(url, params={"conversation_id": "other"}).status_code == 404
        assert c.get(f"{P}/tasks/{t['id']}").json()["priority"] == "medium"
        assert (
            c.post(
                f"{P}/ai/pending/{pend['id']}/cancel", params={"conversation_id": "x"}
            ).status_code
            == 404
        )
        r = c.post(url, params={"conversation_id": cid})
        assert r.status_code == 200 and r.json()["status"] == "executed"


def test_finding9_tool_calls_are_rate_limited_per_conversation():
    s = FakeServices()
    ex = _executor(s)
    ex.max_calls_per_minute = 3
    call = ToolCall("list_tasks", {})
    for _ in range(3):
        assert ex.run(call, tainted=False, conversation_id="A").status == "executed"
    blocked = ex.run(call, tainted=False, conversation_id="A")
    assert blocked.status == "error" and blocked.error_code == "rate_limited"
    assert ex.run(call, tainted=False, conversation_id="B").status == "executed"
    assert any(r["detail"].get("reason") == "rate_limited" for r in s.audit.records)


# --- finding 10: is_silent reads the samples where the chunk parser found them ----------------
def _wav_with_list_chunk(sample: int, junk: bytes) -> bytes:
    pcm = struct.pack("<h", sample) * 16000
    fmt = struct.pack("<4sIHHIIHH", b"fmt ", 16, 1, 1, 16000, 32000, 2, 16)
    lst = struct.pack("<4sI", b"LIST", len(junk)) + junk
    body = b"WAVE" + fmt + lst + struct.pack("<4sI", b"data", len(pcm)) + pcm
    return b"RIFF" + struct.pack("<I", len(body)) + body


def test_finding10_silence_check_uses_the_data_offset_of_non_canonical_wav():
    junk = (
        b"data" + b"\xff\x7f" * 8
    )  # loud-looking bytes, and the word "data", before the real chunk
    silent = _wav_with_list_chunk(0, junk)
    loud = _wav_with_list_chunk(1000, junk)
    info = validate_wav(silent, max_bytes=10**7, max_seconds=60)
    assert info.data_offset != 44 and info.data_bytes == 32000
    assert is_silent(silent) is True and is_silent(silent, info) is True
    assert is_silent(loud) is False
    assert is_silent(wav(1, amp=0)) and not is_silent(wav(1, amp=1000))  # canonical files unchanged


# --- fix verification: auto-executed calls join with their service audit rows ------------------
def test_verification7_executed_and_failed_rows_carry_a_tool_call_id_that_joins_service_rows(
    settings, clock
):
    call = ToolCall("create_task", {"title": "Joined"})
    with make(settings, clock, reply("", call), reply("Done.")) as c:
        chat(c, "add a task")
        items = audit(c, actor="asta")
        tool_row = next(i for i in items if i["action"] == "asta.tool.executed")
        service_row = next(i for i in items if i["action"] == "task.create")
        call_id = tool_row["after"]["tool_call_id"] if "after" in tool_row else None
        call_id = call_id or tool_row.get("detail", {}).get("tool_call_id")
        assert call_id and call_id == service_row["tool_call_id"]


def test_verification7_failed_unit_row_has_tool_call_id():
    s = FakeServices()
    s.tasks = _Port("tasks", s.rec, ValueError("boom"))
    ex = _executor(s)
    out = ex.run(ToolCall("create_task", {"title": "y"}), tainted=False)
    assert out.status == "error"
    failed = next(r for r in s.audit.records if r["action"] == "asta.tool.failed")
    assert isinstance(failed["detail"]["tool_call_id"], str) and failed["detail"]["tool_call_id"]
