"""Run untrusted-file parsing in a child process with hard limits (finding #2 of the 2026-12-05
security review).

Cooperative limits inside the parser (page count, character count, ``Limits.check_time``) cannot
stop a single library call that never returns or allocates without bound. So binary formats are
parsed in a *spawned* child process (stdlib ``multiprocessing``; the child inherits nothing from
the server, not even open database connections) that:

- is killed by the parent after a wall-clock deadline (``import_timeout``),
- has a memory cap: a Windows Job Object (``ctypes``, stdlib) or ``RLIMIT_AS`` on POSIX,
  applied by the child to itself before it touches the data,
- has a CPU-time limit (about twice the wall-clock timeout) and a watchdog thread that exits the
  child when the server process is gone, so a child cannot outlive the server,
- returns only JSON (never pickle: the parent does not deserialise code-capable data from the
  child), size-capped, and the parent rebuilds ``ImportedItem`` objects with type and length
  validation,
- is the only import running at a time (a process-wide semaphore; a second upload fails fast with
  429 ``import_busy`` instead of holding a worker thread), so one upload cannot starve the server
  and two cannot add up their memory.

This is a resource sandbox, not a privilege boundary: the child runs as the same user.

Text-only adapters (manual, pasted text, plain text files) stay in-process: decoding text is
bounded by the request size and has no parser attack surface.
"""

from __future__ import annotations

import json
import multiprocessing as mp
import os
import sys
import threading
import time
from collections import deque
from collections.abc import Callable
from datetime import datetime
from typing import Any

from app.ingestion.base import ImportedEvent, ImportedItem, ImportMeta, IngestError, Limits

# Adapters whose parsers (pypdf, python-docx, openpyxl, python-pptx, icalendar/lxml) read complex,
# attacker-controlled binary or XML structures (and the lxml HTML parser, chat/JSON parsers).
ISOLATED_KINDS = frozenset({
    "pdf", "docx", "xlsx", "pptx", "ics", "ics_feed", "url_page", "whatsapp_chat", "telegram_json",
})  # fmt: skip
MAX_CONCURRENT_IMPORTS = 1
STARTUP_GRACE_SECONDS = 15.0  # interpreter start + imports in the child, on top of the parse limit
SLOT_WAIT_SECONDS = 1.5  # how long a second import waits for the slot before answering 429
MAX_RESULT_BYTES = 64 * 1024 * 1024  # largest message the parent accepts from the child
WATCHDOG_INTERVAL_SECONDS = 1.0

_SLOT = threading.BoundedSemaphore(MAX_CONCURRENT_IMPORTS)


# ---- resource caps (applied inside the child) -------------------------------------------------
def _limit_memory_windows(megabytes: int, cpu_seconds: int | None = None) -> None:
    import ctypes
    from ctypes import wintypes

    class IoCounters(ctypes.Structure):
        _fields_ = [
            (name, ctypes.c_ulonglong)
            for name in (
                "ReadOperationCount", "WriteOperationCount", "OtherOperationCount",
                "ReadTransferCount", "WriteTransferCount", "OtherTransferCount",
            )
        ]  # fmt: skip

    class BasicLimits(ctypes.Structure):
        _fields_ = [
            ("PerProcessUserTimeLimit", ctypes.c_int64),
            ("PerJobUserTimeLimit", ctypes.c_int64),
            ("LimitFlags", wintypes.DWORD),
            ("MinimumWorkingSetSize", ctypes.c_size_t),
            ("MaximumWorkingSetSize", ctypes.c_size_t),
            ("ActiveProcessLimit", wintypes.DWORD),
            ("Affinity", ctypes.c_size_t),
            ("PriorityClass", wintypes.DWORD),
            ("SchedulingClass", wintypes.DWORD),
        ]

    class ExtendedLimits(ctypes.Structure):
        _fields_ = [
            ("BasicLimitInformation", BasicLimits),
            ("IoInfo", IoCounters),
            ("ProcessMemoryLimit", ctypes.c_size_t),
            ("JobMemoryLimit", ctypes.c_size_t),
            ("PeakProcessMemoryUsed", ctypes.c_size_t),
            ("PeakJobMemoryUsed", ctypes.c_size_t),
        ]

    job_object_limit_process_time = 0x00000002
    job_object_limit_process_memory = 0x00000100
    job_object_extended_limit_information = 9
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel32.CreateJobObjectW.restype = wintypes.HANDLE
    kernel32.CreateJobObjectW.argtypes = [wintypes.LPVOID, wintypes.LPCWSTR]
    kernel32.SetInformationJobObject.restype = wintypes.BOOL
    kernel32.SetInformationJobObject.argtypes = [
        wintypes.HANDLE, ctypes.c_int, wintypes.LPVOID, wintypes.DWORD,
    ]  # fmt: skip
    kernel32.AssignProcessToJobObject.restype = wintypes.BOOL
    kernel32.AssignProcessToJobObject.argtypes = [wintypes.HANDLE, wintypes.HANDLE]
    kernel32.GetCurrentProcess.restype = wintypes.HANDLE

    job = kernel32.CreateJobObjectW(None, None)
    if not job:
        raise OSError(ctypes.get_last_error(), "CreateJobObject failed")
    info = ExtendedLimits()
    info.BasicLimitInformation.LimitFlags = job_object_limit_process_memory
    info.ProcessMemoryLimit = megabytes * 1024 * 1024
    if cpu_seconds is not None:
        info.BasicLimitInformation.LimitFlags |= job_object_limit_process_time
        info.BasicLimitInformation.PerProcessUserTimeLimit = cpu_seconds * 10_000_000  # 100 ns
    if not kernel32.SetInformationJobObject(
        job, job_object_extended_limit_information, ctypes.byref(info), ctypes.sizeof(info)
    ):
        raise OSError(ctypes.get_last_error(), "SetInformationJobObject failed")
    if not kernel32.AssignProcessToJobObject(job, kernel32.GetCurrentProcess()):
        raise OSError(ctypes.get_last_error(), "AssignProcessToJobObject failed")
    # The handle is deliberately kept open for the life of this (short-lived) process.


def _limit_memory_posix(megabytes: int, cpu_seconds: int | None = None) -> None:
    import resource

    limit = megabytes * 1024 * 1024
    resource.setrlimit(resource.RLIMIT_AS, (limit, limit))
    if cpu_seconds is not None:
        resource.setrlimit(resource.RLIMIT_CPU, (cpu_seconds, cpu_seconds))


def limit_memory(megabytes: int, cpu_seconds: int | None = None) -> None:
    """Cap this process's memory and CPU time; ``OSError`` if a cap could not be applied."""
    if sys.platform == "win32":
        _limit_memory_windows(megabytes, cpu_seconds)
    else:
        try:
            _limit_memory_posix(megabytes, cpu_seconds)
        except (ValueError, OSError) as exc:
            raise OSError("could not apply the memory limit") from exc


# ---- child side -------------------------------------------------------------------------------
def watch_parent(
    is_parent_alive: Callable[[], bool],
    *,
    interval: float = WATCHDOG_INTERVAL_SECONDS,
    exit_fn: Callable[[int], None] = os._exit,
) -> None:
    """Exit as soon as the parent (the server) is gone. Blocks; run in a daemon thread."""
    while True:
        time.sleep(interval)
        if not is_parent_alive():
            exit_fn(3)
            return


def _start_watchdog() -> None:
    parent = mp.parent_process()
    if parent is None:
        return
    threading.Thread(target=watch_parent, args=(parent.is_alive,), daemon=True).start()


def _encode(message: list[Any]) -> bytes:
    return json.dumps(message, ensure_ascii=False, allow_nan=False).encode("utf-8")


def _child_main(
    conn: Any,
    func: Callable[..., Any],
    args: tuple[Any, ...],
    megabytes: int,
    cpu_seconds: int | None = None,
) -> None:
    """Entry point of the spawned process: cap resources, run ``func(*args)``, send JSON."""
    try:
        _start_watchdog()
        limit_memory(megabytes, cpu_seconds)
        message: list[Any] = ["ok", func(*args)]
    except IngestError as exc:
        message = ["ingest", exc.code, exc.message, exc.status_code]
    except MemoryError:
        message = ["memory"]
    except BaseException as exc:  # noqa: BLE001 - report the class only, never content
        message = ["error", type(exc).__name__]
    try:
        payload = _encode(message)
        if len(payload) > MAX_RESULT_BYTES:
            payload = _encode(["error", "ResultTooLarge"])
    except Exception:  # noqa: BLE001 - e.g. a result that is not JSON-serialisable
        payload = _encode(["error", "SendFailed"])
    try:
        conn.send_bytes(payload)
    finally:
        conn.close()


def _iso(value: datetime | None) -> str | None:
    return value.isoformat() if value is not None else None


def item_to_dict(item: ImportedItem) -> dict[str, Any]:
    ev = item.event
    return {
        "kind": item.kind,
        "title": item.title,
        "text": item.text,
        "external_id": item.external_id,
        "content_hash": item.content_hash,
        "mime": item.mime,
        "page_count": item.page_count,
        "truncated": item.truncated,
        "original_created_at": _iso(item.original_created_at),
        "event": None
        if ev is None
        else {
            "title": ev.title,
            "start_at": ev.start_at.isoformat(),
            "end_at": ev.end_at.isoformat(),
            "all_day": ev.all_day,
            "location": ev.location,
            "description": ev.description,
            "recurrence_rule": ev.recurrence_rule,
            "timezone": ev.timezone,
        },
        "warnings": list(item.warnings),
    }


def parse_in_child(
    kind: str, data: bytes | str, label: str, user_zone: str, limits: dict[str, Any]
) -> list[dict[str, Any]]:
    """The work done in the child: the same ``parse`` call as in-process, with fresh limits."""
    from app.ingestion.registry import get_adapter

    meta = ImportMeta(label=label, user_zone=user_zone, limits=Limits(**limits))
    return [item_to_dict(i) for i in get_adapter(kind).parse(data, meta)]


# ---- parent side: validated rebuild -----------------------------------------------------------
_ITEM_KINDS = frozenset({"document", "text", "event", "skipped"})
_MAX_ITEMS = 100_000
_MAX_SHORT = 10_000  # titles, ids, locations, rules
_MAX_WARNINGS = 200


def _bad() -> IngestError:
    return IngestError("parse_failed", "The file could not be read.")


def _str(value: Any, limit: int) -> str:
    if not isinstance(value, str) or len(value) > limit:
        raise _bad()
    return value


def _opt_str(value: Any, limit: int) -> str | None:
    return None if value is None else _str(value, limit)


def _dt(value: Any) -> datetime:
    try:
        return datetime.fromisoformat(_str(value, 64))
    except ValueError as exc:
        raise _bad() from exc


def _bool(value: Any) -> bool:
    if not isinstance(value, bool):
        raise _bad()
    return value


def item_from_dict(raw: Any) -> ImportedItem:
    """Rebuild an ``ImportedItem`` from child output, rejecting anything of the wrong shape."""
    if not isinstance(raw, dict):
        raise _bad()
    kind = _str(raw.get("kind"), 16)
    if kind not in _ITEM_KINDS:
        raise _bad()
    page_count = raw.get("page_count")
    if page_count is not None and (
        isinstance(page_count, bool) or not isinstance(page_count, int) or page_count < 0
    ):
        raise _bad()
    warnings = raw.get("warnings", [])
    if not isinstance(warnings, list) or len(warnings) > _MAX_WARNINGS:
        raise _bad()
    event: ImportedEvent | None = None
    ev = raw.get("event")
    if ev is not None:
        if not isinstance(ev, dict):
            raise _bad()
        event = ImportedEvent(
            title=_str(ev.get("title"), _MAX_SHORT),
            start_at=_dt(ev.get("start_at")),
            end_at=_dt(ev.get("end_at")),
            all_day=_bool(ev.get("all_day", False)),
            location=_opt_str(ev.get("location"), _MAX_SHORT),
            description=_str(ev.get("description", ""), MAX_RESULT_BYTES),
            recurrence_rule=_opt_str(ev.get("recurrence_rule"), _MAX_SHORT),
            timezone=_opt_str(ev.get("timezone"), 128),
        )
    created = raw.get("original_created_at")
    return ImportedItem(
        kind=kind,
        title=_str(raw.get("title"), _MAX_SHORT),
        text=_str(raw.get("text", ""), MAX_RESULT_BYTES),
        external_id=_opt_str(raw.get("external_id"), _MAX_SHORT),
        content_hash=_opt_str(raw.get("content_hash"), 128),
        mime=_str(raw.get("mime", ""), 255),
        page_count=page_count,
        truncated=_bool(raw.get("truncated", False)),
        original_created_at=None if created is None else _dt(created),
        event=event,
        warnings=tuple(_str(w, _MAX_SHORT) for w in warnings),
    )


def items_from_result(result: Any) -> list[ImportedItem]:
    if not isinstance(result, list) or len(result) > _MAX_ITEMS:
        raise _bad()
    return [item_from_dict(r) for r in result]


# ---- parent side ------------------------------------------------------------------------------
def run_isolated(
    func: Callable[..., Any],
    args: tuple[Any, ...],
    *,
    timeout: float,
    memory_mb: int,
    startup_grace: float = STARTUP_GRACE_SECONDS,
) -> Any:
    """Run ``func(*args)`` (a module-level function) in a child process and return its result.

    The result must be JSON-serialisable. Raises ``IngestError``: ``import_busy`` (429, another
    import is running), ``import_timeout`` (the child was killed at the deadline),
    ``import_resource_limit`` (it died or hit a cap) or whatever error code the function raised.
    """
    if not _SLOT.acquire(timeout=SLOT_WAIT_SECONDS):
        raise IngestError("import_busy", "Another import is still running; try again.", 429)
    try:
        message = _run_child(func, args, timeout, memory_mb, startup_grace)
    finally:
        _SLOT.release()
    tag = message[0] if isinstance(message, list) and message else None
    if tag == "ok" and len(message) == 2:
        return message[1]
    if tag == "ingest" and len(message) == 4:
        code, text, status = message[1:]
        if isinstance(code, str) and isinstance(text, str) and isinstance(status, int):
            raise IngestError(code[:100], text[:500], status)
    if tag == "memory":
        raise _resource_error()
    raise IngestError("parse_failed", "The file could not be read.")


def _run_child(
    func: Callable[..., Any],
    args: tuple[Any, ...],
    timeout: float,
    memory_mb: int,
    startup_grace: float,
) -> Any:
    ctx = mp.get_context("spawn")
    receiver: Any = None
    sender: Any = None
    proc: Any = None
    cpu_seconds = int(2 * timeout) + 5
    try:
        receiver, sender = ctx.Pipe(duplex=False)
        proc = ctx.Process(
            target=_child_main, args=(sender, func, args, memory_mb, cpu_seconds), daemon=True
        )
        proc.start()
        sender.close()
        sender = None
        if not receiver.poll(timeout + startup_grace):
            raise IngestError("import_timeout", "The import took too long and was stopped.")
        try:
            payload = receiver.recv_bytes(MAX_RESULT_BYTES)
        except (EOFError, OSError) as exc:  # killed by a cap, crashed, or oversized message
            raise _resource_error() from exc
        try:
            return json.loads(payload)
        except ValueError as exc:
            raise _bad() from exc
    finally:
        if sender is not None:
            sender.close()
        if receiver is not None:
            receiver.close()
        if proc is not None and proc.pid is not None:  # never join a process that did not start
            if proc.is_alive():
                proc.kill()
            proc.join(5)


def _resource_error() -> IngestError:
    return IngestError(
        "import_resource_limit", "The file needed too much memory or time and was stopped."
    )


def parse_isolated(
    kind: str,
    data: bytes | str,
    meta: ImportMeta,
    *,
    memory_mb: int,
) -> list[ImportedItem]:
    lim = meta.limits
    limits = {
        "max_pages": lim.max_pages,
        "max_chars": lim.max_chars,
        "max_events": lim.max_events,
        "timeout_seconds": lim.timeout_seconds,
    }
    result = run_isolated(
        parse_in_child,
        (kind, data, meta.label, meta.user_zone, limits),
        timeout=lim.timeout_seconds,
        memory_mb=memory_mb,
    )
    return items_from_result(result)


# ---- rate limit -------------------------------------------------------------------------------
_RATE_LOCK = threading.Lock()
_RATE: dict[str, deque[float]] = {}


def check_rate(key: str, per_minute: int, *, now: Callable[[], float] = time.monotonic) -> None:
    """Allow at most ``per_minute`` imports per rolling minute for ``key`` (one data directory)."""
    t = now()
    with _RATE_LOCK:
        hits = _RATE.setdefault(key, deque())
        while hits and t - hits[0] >= 60.0:
            hits.popleft()
        if len(hits) >= per_minute:
            raise IngestError(
                "import_rate_limited", "Too many imports in the last minute; wait a moment.", 429
            )
        hits.append(t)
