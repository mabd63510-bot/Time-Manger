"""Pure interval and conflict logic. Never moves or alters fixed events."""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime


@dataclass(frozen=True)
class Interval:
    start: datetime
    end: datetime
    kind: str = "busy"  # "event" | "work_session" | "busy"
    id: str = ""
    title: str = ""
    is_fixed: bool = False


def overlaps(a_start: datetime, a_end: datetime, b_start: datetime, b_end: datetime) -> bool:
    return a_start < b_end and b_start < a_end


def find_conflicts(candidates: Sequence[Interval], busy: Sequence[Interval]) -> list[Interval]:
    """Busy intervals that overlap any candidate (deduplicated, sorted by start)."""
    seen: set[tuple[str, str, datetime]] = set()
    out: list[Interval] = []
    for c in candidates:
        for b in busy:
            if overlaps(c.start, c.end, b.start, b.end):
                key = (b.kind, b.id, b.start)
                if key not in seen:
                    seen.add(key)
                    out.append(b)
    return sorted(out, key=lambda i: (i.start, i.id))


def is_blocking(i: Interval) -> bool:
    """Fixed events and work sessions can conflict; flexible events cannot."""
    return i.kind == "work_session" or i.is_fixed


def pairwise_conflicts(items: Sequence[Interval]) -> list[tuple[Interval, Interval]]:
    blocking = sorted((i for i in items if is_blocking(i)), key=lambda i: i.start)
    out: list[tuple[Interval, Interval]] = []
    for idx, a in enumerate(blocking):
        for b in blocking[idx + 1 :]:
            if b.start >= a.end:
                break
            out.append((a, b))
    return out
