"""Deterministic proposal extractor: a task is proposed only when a line literally contains a date.

No AI. The parser is strict: ISO ``2026-06-30``, day-first dotted ``30.06.2026`` and English month
names (``30 June 2026``, ``June 30, 2026``). A line with zero or several distinct dates yields no
proposal. The title is the line itself (whitespace-collapsed, truncated), never rewritten.

A date only becomes a *deadline* when a deadline keyword is on the same line (due, deadline, by,
submit, until and Hebrew/Arabic equivalents). Any other date is only reported as ``date_mentioned``
(a meeting or a historical date is not a deadline).
"""

import re
from dataclasses import dataclass
from datetime import date

MONTHS = {
    name: i
    for i, names in enumerate(
        [
            ("january", "jan"), ("february", "feb"), ("march", "mar"), ("april", "apr"),
            ("may",), ("june", "jun"), ("july", "jul"), ("august", "aug"),
            ("september", "sep", "sept"), ("october", "oct"), ("november", "nov"),
            ("december", "dec"),
        ],
        start=1,
    )
    for name in names
}  # fmt: skip
_MON = "|".join(sorted(MONTHS, key=len, reverse=True))
_ISO = re.compile(r"(?<![\d.-])(\d{4})-(\d{2})-(\d{2})(?![\d-])")
_DOTTED = re.compile(r"(?<![\d.])(\d{1,2})\.(\d{1,2})\.(\d{4})(?![\d.])")
_DMY = re.compile(
    rf"(?<!\d)(\d{{1,2}})(?:st|nd|rd|th)?\s+({_MON})\.?,?\s+(\d{{4}})(?!\d)", re.IGNORECASE
)
_MDY = re.compile(
    rf"\b({_MON})\.?\s+(\d{{1,2}})(?:st|nd|rd|th)?,?\s+(\d{{4}})(?!\d)", re.IGNORECASE
)
# Deadline keywords (whole words); \w is Unicode-aware, so Hebrew and Arabic words work too.
_DEADLINE = re.compile(
    r"(?<!\w)(?:due|deadlines?|by|submit\w*|until"
    r"|עד|הגשה|להגשה|להגיש|מועד\s+אחרון|דדליין"
    r"|حتى|قبل|التسليم|تسليم|موعد\s+التسليم|الموعد\s+النهائي|آخر\s+موعد|ينتهي)(?!\w)",
    re.IGNORECASE,
)
MAX_LINE = 500
MAX_LINES = 5_000
MAX_PROPOSALS = 50
TITLE_MAX = 200


@dataclass(frozen=True)
class TaskProposal:
    title: str
    due: date  # the date found on the line
    line: int  # 1-based line number in the text
    is_deadline: bool = False  # True only when a deadline keyword is on the line


def _valid(y: int, m: int, d: int) -> date | None:
    if not 1970 <= y <= 2199:
        return None
    try:
        return date(y, m, d)
    except ValueError:
        return None


def find_dates(line: str) -> set[date]:
    found: set[date] = set()
    for m in _ISO.finditer(line):
        found.add(d) if (d := _valid(int(m[1]), int(m[2]), int(m[3]))) else None
    for m in _DOTTED.finditer(line):
        found.add(d) if (d := _valid(int(m[3]), int(m[2]), int(m[1]))) else None
    for m in _DMY.finditer(line):
        found.add(d) if (d := _valid(int(m[3]), MONTHS[m[2].lower()], int(m[1]))) else None
    for m in _MDY.finditer(line):
        found.add(d) if (d := _valid(int(m[3]), MONTHS[m[1].lower()], int(m[2]))) else None
    return found


def extract_task_proposals(text: str) -> list[TaskProposal]:
    out: list[TaskProposal] = []
    for number, raw in enumerate(text.split("\n")[:MAX_LINES], start=1):
        line = " ".join(raw.split())
        if not line or len(line) > MAX_LINE:
            continue
        dates = find_dates(line)
        if len(dates) != 1:
            continue
        out.append(
            TaskProposal(line[:TITLE_MAX], next(iter(dates)), number, bool(_DEADLINE.search(line)))
        )
        if len(out) >= MAX_PROPOSALS:
            break
    return out
