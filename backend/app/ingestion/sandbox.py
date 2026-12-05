"""Run untrusted-file parsing in a child process with hard limits (finding #2 of the 2026-12-05
security review).

Cooperative limits inside the parser (page count, character count, ``Limits.check_time``) cannot
stop a single library call that never returns or allocates without bound. So binary formats are
parsed in a *spawned* child process (stdlib ``multiprocessing``; the child inherits nothing from
the server, not even open database connections) that:

- is killed by the parent after a wall-clock deadline (``import_timeout``),
- has a memory cap: a Windows Job Object (``ctypes``, stdlib) or ``RLIMIT_AS`` on POSIX,
  applied by the child to itself before it touches the data,
- returns only plain, picklable results (``ImportedItem`` dataclasses) or an error code,
- is the only import running at a time (a process-wide semaphore), so one upload cannot starve
  the server and two cannot add up their memory.

Text-only adapters (manual, pasted text, plain text files) stay in-process: decoding text is
bounded by the request size and has no parser attack surface.
"""

from __future__ import annotations

import multiprocessing as mp
import sys
import threading
import time
from collections import deque
from collections.abc import Callable
from typing import Any

from app.ingestion.base import ImportedItem, ImportMeta, IngestError, Limits

# Adapters whose parsers (pypdf, python-docx, openpyxl, python-pptx, icalendar/lxml) read complex,
# attacker-controlled binary or XML structures.
ISOLATED_KINDS = frozenset({"pdf", "docx", "xlsx", "pptx", "ics"})
MAX_CONCURRENT_IMPORTS = 1
STARTUP_GRACE_SECONDS = 15.0  # interpreter start + imports in the child, on top of the parse limit

_SLOT = threading.BoundedSemaphore(MAX_CONCURRENT_IMPORTS)


# ---- memory caps (applied inside the child) ---------------------------------------------------
def _limit_memory_windows(megabytes: int) -> None:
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
    if not kernel32.SetInformationJobObject(
        job, job_object_extended_limit_information, ctypes.byref(info), ctypes.sizeof(info)
    ):
        raise OSError(ctypes.get_last_error(), "SetInformationJobObject failed")
    if not kernel32.AssignProcessToJobObject(job, kernel32.GetCurrentProcess()):
        raise OSError(ctypes.get_last_error(), "AssignProcessToJobObject failed")
    # The handle is deliberately kept open for the life of this (short-lived) process.


def _limit_memory_posix(megabytes: int) -> None:
    import resource

    limit = megabytes * 1024 * 1024
    resource.setrlimit(resource.RLIMIT_AS, (limit, limit))


def limit_memory(megabytes: int) -> None:
    """Cap this process's memory; raises ``OSError`` if the cap could not be applied."""
    if sys.platform == "win32":
        _limit_memory_windows(megabytes)
    else:
        try:
            _limit_memory_posix(megabytes)
        except (ValueError, OSError) as exc:
            raise OSError("could not apply the memory limit") from exc


# ---- child side -------------------------------------------------------------------------------
def _child_main(conn: Any, func: Callable[..., Any], args: tuple[Any, ...], megabytes: int) -> None:
    """Entry point of the spawned process: cap memory, run ``func(*args)``, send the outcome."""
    try:
        limit_memory(megabytes)
        message: tuple[Any, ...] = ("ok", func(*args))
    except IngestError as exc:
        message = ("ingest", exc.code, exc.message, exc.status_code)
    except MemoryError:
        message = ("memory",)
    except BaseException as exc:  # noqa: BLE001 - report the class only, never content
        message = ("error", type(exc).__name__)
    try:
        conn.send(message)
    except Exception:  # noqa: BLE001 - e.g. a result that cannot be pickled
        conn.send(("error", "SendFailed"))
    finally:
        conn.close()


def parse_in_child(
    kind: str, data: bytes | str, label: str, user_zone: str, limits: dict[str, Any]
) -> list[ImportedItem]:
    """The work done in the child: the same ``parse`` call as in-process, with fresh limits."""
    from app.ingestion.registry import get_adapter

    meta = ImportMeta(label=label, user_zone=user_zone, limits=Limits(**limits))
    return get_adapter(kind).parse(data, meta)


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

    Raises ``IngestError``: ``import_busy`` (429, another import is running), ``import_timeout``
    (the child was killed at the deadline), ``import_resource_limit`` (it died or hit the memory
    cap) or whatever error code the function itself raised.
    """
    if not _SLOT.acquire(timeout=timeout):
        raise IngestError("import_busy", "Another import is still running; try again.", 429)
    ctx = mp.get_context("spawn")
    receiver, sender = ctx.Pipe(duplex=False)
    proc = ctx.Process(target=_child_main, args=(sender, func, args, memory_mb), daemon=True)
    try:
        proc.start()
        sender.close()
        if not receiver.poll(timeout + startup_grace):
            raise IngestError("import_timeout", "The import took too long and was stopped.")
        try:
            message = receiver.recv()
        except (EOFError, OSError) as exc:  # killed by the memory cap or crashed
            raise _resource_error() from exc
    finally:
        receiver.close()
        if proc.is_alive():
            proc.kill()
        proc.join(5)
        _SLOT.release()
    tag = message[0]
    if tag == "ok":
        return message[1]
    if tag == "ingest":
        raise IngestError(message[1], message[2], message[3])
    if tag == "memory":
        raise _resource_error()
    raise IngestError("parse_failed", "The file could not be read.")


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
    result: list[ImportedItem] = run_isolated(
        parse_in_child,
        (kind, data, meta.label, meta.user_zone, limits),
        timeout=lim.timeout_seconds,
        memory_mb=memory_mb,
    )
    return result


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
