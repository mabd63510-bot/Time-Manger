import json
from datetime import timedelta

import pytest

from app.ai.tools import (
    InMemoryPendingStore,
    RiskTier,
    Tool,
    ToolExecutor,
    ToolRegistry,
    build_default_registry,
    needs_confirmation,
)
from app.ai.types import ToolCall

from .conftest import TASK_ID, FakeServices

FORBIDDEN_WORDS = (
    "shell",
    "exec",
    "file",
    "fetch",
    "http",
    "url",
    "source",
    "claude",
    "sql",
    "code",
)


def make(services=None):
    services = services or FakeServices()
    reg = build_default_registry()
    return ToolExecutor(reg, services, InMemoryPendingStore()), services


def test_registry_has_no_dangerous_or_generic_tools():
    reg = build_default_registry()
    for name in reg.names():
        assert not any(w in name for w in FORBIDDEN_WORDS), name
    for t in reg:
        assert t.tier in RiskTier
    assert len(reg.names()) == len(set(reg.names()))


@pytest.mark.parametrize("name", ["run_shell", "read_file", "fetch_url", "execute", "python_eval"])
def test_registry_refuses_forbidden_tool_names(name):
    from app.ai.tools import ListTasksArgs

    with pytest.raises(ValueError):
        ToolRegistry().register(Tool(name, "x", ListTasksArgs, RiskTier.READ, lambda s, a: 1, str))


def test_tier_assignments():
    reg = build_default_registry()
    tiers = {t.name: t.tier for t in reg}
    assert tiers["list_tasks"] is RiskTier.READ
    assert tiers["find_free_time"] is RiskTier.READ
    assert tiers["create_task"] is RiskTier.LOW
    for important in (
        "delete_task",
        "update_task",
        "set_task_status",
        "create_event",
        "delete_event",
        "schedule_work_session",
        "move_work_session",
        "bulk_move_deadlines",
        "delete_note",
        "forget_memory",
    ):
        assert tiers[important] is RiskTier.IMPORTANT


def test_policy_matrix():
    reg = build_default_registry()
    get = reg.get
    assert needs_confirmation(get("list_tasks"), tainted=False) is None
    assert needs_confirmation(get("list_tasks"), tainted=True) is None  # reads have no effect
    assert needs_confirmation(get("create_task"), tainted=False) is None
    assert needs_confirmation(get("create_task"), tainted=True) == "derived_from_imported_content"
    assert needs_confirmation(get("delete_task"), tainted=False) == "important_change"


def test_read_tool_executes_and_is_audited():
    ex, s = make()
    out = ex.run(ToolCall("list_tasks", {"status": "pending"}), tainted=False)
    assert out.status == "executed"
    assert s.names == ["tasks.list_tasks"]
    assert s.audit.records[-1]["status"] == "executed"


def test_low_tool_runs_in_clean_turn_but_needs_confirmation_when_tainted():
    ex, s = make()
    args = {"title": "Read chapter 3"}
    assert ex.run(ToolCall("create_task", args), tainted=False).status == "executed"
    assert s.names == ["tasks.create_task"]
    s.rec.calls.clear()
    out = ex.run(ToolCall("create_task", args), tainted=True)
    assert (
        out.status == "pending_confirmation"
        and out.pending.reason == "derived_from_imported_content"
    )
    assert s.names == []  # never executed


def test_important_tool_never_executes_without_confirmation():
    ex, s = make()
    out = ex.run(ToolCall("delete_task", {"task_id": TASK_ID}), tainted=False)
    assert out.status == "pending_confirmation"
    assert s.names == []
    assert "NOT executed" in out.for_model()
    done = ex.confirm(out.pending.id)
    assert done.status == "executed" and s.names == ["tasks.delete_task"]
    assert ex.confirm(out.pending.id) is None  # single use


def test_cancel_removes_pending_without_executing():
    ex, s = make()
    p = ex.run(ToolCall("delete_task", {"task_id": TASK_ID}), tainted=False).pending
    assert ex.cancel(p.id) is True and ex.cancel(p.id) is False
    assert ex.confirm(p.id) is None
    assert s.names == []
    assert s.audit.records[-1]["status"] == "canceled"


def test_pending_expires():
    store = InMemoryPendingStore(ttl=timedelta(seconds=-1))
    ex = ToolExecutor(build_default_registry(), FakeServices(), store)
    p = ex.run(ToolCall("delete_task", {"task_id": TASK_ID}), tainted=False).pending
    assert ex.confirm(p.id) is None


@pytest.mark.parametrize(
    "name,args",
    [
        ("delete_task", {"task_id": "not-a-uuid"}),
        ("delete_task", {"task_id": TASK_ID, "extra": 1}),
        ("create_task", {"title": ""}),
        ("create_task", {"title": "x", "deadline_at": "2026-03-01T10:00:00"}),  # naive datetime
        ("create_task", {"title": "x", "priority": "asap"}),
        ("set_task_status", {"task_id": TASK_ID, "to": "missed"}),  # system-only state
        (
            "find_free_time",
            {"duration_minutes": 0, "start": "2026-03-01T10:00:00Z", "end": "2026-03-02T10:00:00Z"},
        ),
        ("bulk_move_deadlines", {"task_ids": [], "deadline_at": "2026-03-01T10:00:00Z"}),
    ],
)
def test_invalid_arguments_rejected_before_anything_runs(name, args):
    ex, s = make()
    out = ex.run(ToolCall(name, args), tainted=False)
    assert out.status == "error" and out.error_code == "invalid_arguments"
    assert s.names == [] and not ex.pending.list()


def test_unknown_tool_rejected():
    ex, s = make()
    out = ex.run(ToolCall("run_shell", {"cmd": "dir"}), tainted=False)
    assert out.status == "error" and out.error_code == "unknown_tool"
    assert s.names == []


def test_handler_error_is_reported_not_raised():
    s = FakeServices()

    class Boom(Exception):
        code = "schedule_conflict"
        message = "Overlaps a fixed event."

    from .conftest import _Port

    s.sessions = _Port("sessions", s.rec, Boom())
    ex, _ = make(s)
    args = {
        "task_id": TASK_ID,
        "start_at": "2026-03-01T10:00:00Z",
        "end_at": "2026-03-01T11:00:00Z",
    }
    p = ex.run(ToolCall("schedule_work_session", args), tainted=False).pending
    out = ex.confirm(p.id)
    assert out.status == "error" and out.error_code == "schedule_conflict"


def test_audit_never_contains_free_text():
    ex, s = make()
    ex.run(ToolCall("create_note", {"title": "SECRET-TITLE", "body": "SECRET-BODY"}), tainted=False)
    ex.run(ToolCall("delete_task", {"task_id": TASK_ID}), tainted=False)
    dump = json.dumps(s.audit.records)
    assert "SECRET" not in dump


def test_results_are_truncated_for_the_model():
    s = FakeServices()
    from .conftest import _Port

    s.tasks = _Port("tasks", s.rec, [{"title": "x" * 500}] * 100)
    ex, _ = make(s)
    out = ex.run(ToolCall("list_tasks", {}), tainted=False)
    assert len(out.for_model()) < 7000
    assert out.untrusted is True  # stored text taints the rest of the turn


def test_tool_json_schemas_are_valid_objects():
    for d in build_default_registry().definitions():
        assert d.parameters["type"] == "object"
        assert d.parameters.get("additionalProperties") is False


def test_weekly_repeat_on_several_days_until_the_end_of_the_month():
    from app.ai.tools import CreateEventArgs, rrule_for

    a = CreateEventArgs(
        title="Gym",
        start_at="2026-12-07T20:30:00+02:00",
        repeat="weekly",
        repeat_days=["MO", "TU", "MO"],
        repeat_until="2026-12-31T23:59:00+02:00",
    )
    assert rrule_for(a) == "FREQ=WEEKLY;BYDAY=MO,TU;UNTIL=20261231T215900Z"
