# ruff: noqa: E501
"""Deterministic event finder: timetables and dated lines in imported or pasted text.

No AI. Reads the text the import adapters produce (Excel and Word tables arrive as tab-separated
rows, ``# Sheet`` lines separate sheets) or text the user pastes. Three shapes are understood:

* **Day grid**: a header row naming two or more weekdays; the other rows start with a time (or a
  time range) and each cell under a weekday is a class. A class that spans several time rows is
  merged into one event.
* **Time grid**: the transposed form, a header row of two or more times and one weekday per row.
* **Rows / lines**: one event per line, with a weekday or exactly one date, a time or time range,
  and a title (what is left of the line).

A weekday without a date means "every week" (suggested as weekly); a single date means once. The
same title on the same day and time is one suggestion. Nothing here touches the database.
"""

from __future__ import annotations

import contextlib
import re
from dataclasses import dataclass, field
from datetime import date, time
from typing import Literal

from app.ai.dates import _WEEKDAYS, _weekday_of, normalize
from app.ingestion.extract import _DMY, _DOTTED, _ISO, _MDY, find_dates

MAX_LINES = 5_000
MAX_LINE = 300  # longer lines are prose: left to the AI fallback
MAX_SUGGESTIONS = 100
TITLE_MAX = 120
DEFAULT_MINUTES = 60
WEEKDAY_CODES = ("MO", "TU", "WE", "TH", "FR", "SA", "SU")

# 10:00, 9:30, 10:00:00 (Excel times); ranges with - – — to עד إلى الى
_T = r"([01]?\d|2[0-3])[:.]([0-5]\d)(?::[0-5]\d)?"
_RANGE = re.compile(rf"(?<![\d:.]){_T}\s*(?:-|–|—|to|עד|الى|إلى)\s*{_T}(?![\d:])", re.IGNORECASE)
_CLOCK = re.compile(r"(?<![\d:.])([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?(?![\d:])")
_SLASH_DATE = re.compile(r"(?<![\d/])(\d{1,2})/(\d{1,2})/(\d{4})(?![\d/])")
_CELL_SPLIT = re.compile(r"\t|\s*\|\s*")
# Hebrew letter days: א' ב' ... ו' and ש' (with or without יום)
_HEB_LETTER = {"א": 6, "ב": 0, "ג": 1, "ד": 2, "ה": 3, "ו": 4, "ש": 5}
_HEB_LETTER_RE = re.compile(r"^(?:יום\s*)?([אבגדהוש])['\"]?$")
_DAY_PREFIX = re.compile(r"^(?:יום|يوم)\s+")
_GAP = "\x00"  # where a time, date or weekday was removed from a title
_LEAD_IN = re.compile(
    r"(?<![^\W\d_])(?:is on|every|each|on|at|from|כל|בשעה|ב|ב-|ביום|كل|في|الساعة|يوم)\s*\x00",
    re.IGNORECASE,
)
_EDGE = re.compile(r"^[\s\-–—|,:;/.()\[\]]+|[\s\-–—|,:;/.()\[\]]+$")


@dataclass
class FoundEvent:
    title: str
    weekday: int | None  # Monday = 0 (weekly); None when ``on_date`` is set
    on_date: date | None  # one-time event
    start: time | None  # None = all day
    end: time | None
    evidence: str
    source: Literal["table", "text"] = "text"
    count: int = 1

    @property
    def repeat(self) -> Literal["weekly", "once"]:
        return "weekly" if self.on_date is None else "once"

    @property
    def weekday_code(self) -> str | None:
        return WEEKDAY_CODES[self.weekday] if self.weekday is not None else None

    def key(self) -> tuple[object, ...]:
        return (normalize(self.title), self.weekday, self.on_date, self.start, self.end)


@dataclass
class _Grid:
    kind: Literal["days", "times"]
    columns: dict[int, int] = field(default_factory=dict)  # col -> weekday (days)
    times: dict[int, tuple[time, time | None]] = field(default_factory=dict)  # col -> slot


# ---- small parsers -----------------------------------------------------------------------------
def _plus(start: time, minutes: int) -> time:
    """``start`` + ``minutes``, capped at 23:59 (events never cross midnight here)."""
    total = min(start.hour * 60 + start.minute + minutes, 23 * 60 + 59)
    return time(total // 60, total % 60)


def _time(h: str, m: str) -> time:
    return time(int(h), int(m))


def time_range(text: str) -> tuple[time, time | None] | None:
    """First time range (``10:00-11:30``) or single time (``10:00``) in ``text``."""
    m = _RANGE.search(text)
    if m:
        start, end = _time(m[1], m[2]), _time(m[3], m[4])
        return (start, end) if end > start else (start, None)
    m = _CLOCK.search(text)
    return (_time(m[1], m[2]), None) if m else None


def is_time_only(text: str) -> bool:
    t = text.strip()
    return bool(t) and not _EDGE.sub("", _CLOCK.sub("", _RANGE.sub("", t))).strip()


def weekday_cell(text: str) -> int | None:
    """Weekday when the whole cell is just a day name (``Sunday``, ``ראשון``, ``יום ב'``)."""
    t = _DAY_PREFIX.sub("", normalize(_EDGE.sub("", text)))
    if not t:
        return None
    m = _HEB_LETTER_RE.match(normalize(text).strip())
    if m:
        return _HEB_LETTER[m[1]]
    for idx, names in _WEEKDAYS:
        for name in names:
            core = name[2:] if name.startswith("ال") else name
            if t in (name, core, "ال" + core, name.rstrip(".")):
                return idx
    return None


def dates_in(text: str) -> set[date]:
    found = find_dates(text)
    for m in _SLASH_DATE.finditer(text):
        with contextlib.suppress(ValueError):
            found.add(date(int(m[3]), int(m[2]), int(m[1])))
    return found


def _weekday_in(text: str) -> int | None:
    for cell in _CELL_SPLIT.split(text):
        wd = weekday_cell(cell)
        if wd is not None:
            return wd
    return _weekday_of(normalize(text))


_WEEKDAY_WORDS = sorted(
    {w for _, names in _WEEKDAYS for w in names}
    | {"יום", "يوم", "الأحد", "الإثنين", "الأثنين", "الأربعاء", "الجمعة"},
    key=len,
    reverse=True,
)
_WEEKDAY_WORD_RE = re.compile(
    r"(?<![^\W\d_])(?:[בלוה])?(?:"
    + "|".join(re.escape(w) for w in _WEEKDAY_WORDS)
    + r")(?![^\W\d_])",
    re.IGNORECASE,
)


def clean_title(text: str) -> str:
    """The line without its times, dates and weekday words."""
    cells = [c for c in _CELL_SPLIT.split(text) if c.strip() and weekday_cell(c) is None]
    t = " ".join(cells)
    t = _RANGE.sub(_GAP, t)
    t = re.sub(r"\d{1,2}:\d{2}:\d{2}", _GAP, t)  # Excel times / "2027-01-12 00:00:00"
    t = _CLOCK.sub(_GAP, t)
    for rx in (_ISO, _DOTTED, _DMY, _MDY, _SLASH_DATE):
        t = rx.sub(_GAP, t)
    t = _WEEKDAY_WORD_RE.sub(_GAP, t)
    for _ in range(3):  # "every Monday at 18:00" -> drop the little words that led to a gap
        t = _LEAD_IN.sub(_GAP, t)
    # Punctuation that only separated a removed time or date: "lecture 14:00, Hall 2"
    t = re.sub(r"\x00[\s\x00]*[,;:]", _GAP, t)
    t = _EDGE.sub("", re.sub(r"\s+", " ", t.replace(_GAP, " "))).strip()
    return t[:TITLE_MAX]


# ---- shapes ------------------------------------------------------------------------------------
def _header(cells: list[str]) -> _Grid | None:
    days = {i: wd for i, c in enumerate(cells) if (wd := weekday_cell(c)) is not None}
    if len(days) >= 2 and len(set(days.values())) >= 2:
        return _Grid("days", columns=days)
    slots = {
        i: tr
        for i, c in enumerate(cells)
        if c.strip() and is_time_only(c) and (tr := time_range(c))
    }
    if len(slots) >= 2:
        return _Grid("times", times=slots)
    return None


def _grid_rows(
    grid: _Grid, rows: list[list[str]], raw: list[str]
) -> list[tuple[int, int, time, time | None, str, str]]:
    """(column, weekday, start, end, title, evidence) for every filled cell of a grid."""
    out: list[tuple[int, int, time, time | None, str, str]] = []
    for cells, line in zip(rows, raw, strict=True):
        if grid.kind == "days":
            slot = next(
                (
                    time_range(c)
                    for i, c in enumerate(cells)
                    if i not in grid.columns and time_range(c)
                ),
                None,
            )
            if slot is None:
                continue
            for col, wd in grid.columns.items():
                cell = cells[col].strip() if col < len(cells) else ""
                if cell and not is_time_only(cell) and weekday_cell(cell) is None:
                    out.append((col, wd, slot[0], slot[1], cell, line))
        else:
            wd = next((w for c in cells if (w := weekday_cell(c)) is not None), None)
            if wd is None:
                continue
            for col, (start, end) in grid.times.items():
                cell = cells[col].strip() if col < len(cells) else ""
                if cell and not is_time_only(cell) and weekday_cell(cell) is None:
                    out.append((col, wd, start, end, cell, line))
    return out


def _merge_grid(
    items: list[tuple[int, int, time, time | None, str, str]],
) -> list[FoundEvent]:
    """Fill missing end times from the next row and join a class that spans several rows."""
    by_col: dict[tuple[int, int], list[tuple[time, time | None, str, str]]] = {}
    for col, wd, start, end, title, ev in items:
        by_col.setdefault((col, wd), []).append((start, end, title, ev))
    all_starts = sorted({s for _, _, s, *_ in items})
    gaps = [
        (b.hour * 60 + b.minute) - (a.hour * 60 + a.minute)
        for a, b in zip(all_starts, all_starts[1:], strict=False)
    ]
    step = min(gaps) if gaps else DEFAULT_MINUTES
    out: list[FoundEvent] = []
    for (_col, wd), cells in by_col.items():
        cells.sort(key=lambda c: c[0])
        merged: list[FoundEvent] = []
        for start, end, title, ev in cells:
            if end is None:
                later = [s for s in all_starts if s > start]
                end = later[0] if later else _plus(start, step)
            prev = merged[-1] if merged else None
            if prev and normalize(prev.title) == normalize(title) and prev.end == start:
                prev.end = end
                continue
            merged.append(FoundEvent(title[:TITLE_MAX], wd, None, start, end, ev.strip(), "table"))
        out.extend(merged)
    return out


def _line_event(line: str) -> FoundEvent | None:
    if len(line) > MAX_LINE:
        return None
    dates = dates_in(line)
    if len(dates) > 1:
        return None
    slot = time_range(line)
    on_date = next(iter(dates)) if dates else None
    weekday = None if on_date else _weekday_in(line)
    if on_date is None and (weekday is None or slot is None):
        return None  # a weekday alone is too vague; a date alone is an all-day event
    title = clean_title(line)
    if len(title) < 2:
        return None
    start, end = slot if slot else (None, None)
    source: Literal["table", "text"] = "table" if "\t" in line else "text"
    return FoundEvent(title, weekday, on_date, start, end, " ".join(line.split()), source)


def find_events(text: str) -> list[FoundEvent]:
    """Suggested events in ``text`` (grids first, then single lines), grouped, at most 100."""
    lines = text.replace("\r\n", "\n").split("\n")[:MAX_LINES]
    found: list[FoundEvent] = []
    i = 0
    while i < len(lines):
        cells = _CELL_SPLIT.split(lines[i])
        grid = _header(cells) if "\t" in lines[i] or "|" in lines[i] else None
        if grid is None:
            ev = _line_event(lines[i])
            if ev:
                found.append(ev)
            i += 1
            continue
        j = i + 1
        body: list[list[str]] = []
        raw: list[str] = []
        while (
            j < len(lines)
            and not lines[j].startswith("# ")
            and _header(_CELL_SPLIT.split(lines[j])) is None
        ):
            body.append(_CELL_SPLIT.split(lines[j]))
            raw.append(lines[j])
            j += 1
        found.extend(_merge_grid(_grid_rows(grid, body, raw)))
        i = j
    grouped: dict[tuple[object, ...], FoundEvent] = {}
    for ev in found:
        if ev.end is None and ev.start is not None:
            ev.end = _plus(ev.start, DEFAULT_MINUTES)
        k = ev.key()
        if k in grouped:
            grouped[k].count += 1
        else:
            grouped[k] = ev
    out = list(grouped.values())
    out.sort(key=lambda e: (e.on_date or date.min, e.weekday if e.weekday is not None else -1,
                            e.start or time.min, normalize(e.title)))  # fmt: skip
    return out[:MAX_SUGGESTIONS]
