"""Deterministic relative-date resolver for English, Hebrew and Arabic (R-134).

Pure functions, no I/O, no model. Used to resolve or check the dates a model proposes *before*
anything is stored or scheduled: a relative phrase ("tomorrow", "by Friday", "next week",
"30/6") is resolved from the reference day by fixed rules, and a model date that disagrees with
an unambiguous phrase is replaced by the deterministic one.

Conventions (documented in ADR-0014 and docs/AI_MODELS.md):

* numeric dates are day-first (30/6 is 30 June); a missing year picks the next occurrence on or
  after the reference day; a date whose day and month could be swapped (5/6) is flagged ambiguous;
* a bare weekday ("Friday", "on Friday") is the next upcoming one, strictly after the reference
  day; "by/until/due Friday" counts the reference day itself ("by Friday" on a Friday is today);
* "next <weekday>" is also strictly after the reference day but is flagged ambiguous when it
  falls within the current week (people mean either the coming one or the one a week later);
* "next week" alone is a span (``date`` .. ``span_end``), never a single deadline: ambiguous.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from datetime import date, time, timedelta
from typing import Literal

Kind = Literal["relative", "weekday", "numeric", "named_month", "iso", "offset", "week"]


@dataclass(frozen=True)
class DateResolution:
    date: date
    kind: Kind
    ambiguous: bool = False
    time: time | None = None
    span_end: date | None = None  # last day of a span such as "next week"
    inferred_year: bool = False
    matched: str = ""


# --- normalization ---------------------------------------------------------------------------
_ALEF = str.maketrans({"أ": "ا", "إ": "ا", "آ": "ا", "ى": "ي", "ؤ": "و", "ئ": "ي"})
_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789")


def normalize(text: str) -> str:
    """NFKC, no diacritics/tatweel, unified alef/yaa, casefold, collapsed spaces."""
    t = unicodedata.normalize("NFKC", text)
    t = "".join(c for c in unicodedata.normalize("NFD", t) if unicodedata.category(c) != "Mn")
    t = t.replace("ـ", "").replace("׳", "'").replace("’", "'").translate(_ALEF).translate(_DIGITS)
    return re.sub(r"\s+", " ", t).strip().casefold()


def _words(spec: str) -> list[str]:
    return [normalize(w) for w in spec.split("|") if w.strip()]


# Monday = 0 ... Sunday = 6
_WEEKDAYS: list[tuple[int, list[str]]] = [
    (0, _words("monday|mon|שני|الاثنين|الاثنين|الإثنين")),
    (1, _words("tuesday|tue|tues|שלישי|الثلاثاء")),
    (2, _words("wednesday|wed|רביעי|الاربعاء")),
    (3, _words("thursday|thu|thur|thurs|חמישי|الخميس")),
    (4, _words("friday|fri|שישי|الجمعه|الجمعة")),
    (5, _words("saturday|שבת|السبت")),
    (6, _words("sunday|ראשון|الاحد")),
]
_MONTH_SPECS = [
    "january|jan|ינואר|يناير|كانون الثاني",
    "february|feb|פברואר|فبراير|شباط",
    "march|mar|מרץ|מרס|مارس|اذار",
    "april|apr|אפריל|ابريل|نيسان",
    "may|מאי|مايو|ايار",
    "june|jun|יוני|يونيو|حزيران",
    "july|jul|יולי|يوليو|تموز",
    "august|aug|אוגוסט|اغسطس|اب",
    "september|sep|sept|ספטמבר|سبتمبر|ايلول",
    "october|oct|אוקטובר|اكتوبر|تشرين الاول",
    "november|nov|נובמבר|نوفمبر|تشرين الثاني",
    "december|dec|דצמבר|ديسمبر|كانون الاول",
]
_MONTHS: dict[str, int] = {w: i for i, spec in enumerate(_MONTH_SPECS, 1) for w in _words(spec)}

_TODAY = _words("today|tonight|היום|הערב|اليوم|الليله|الليلة")
_TOMORROW = _words("tomorrow|tmrw|מחר|غدا|غدًا|بكره|بكرة")
_DAY_AFTER = _words("day after tomorrow|מחרתיים|بعد غد|بعد بكره|بعد بكرة")
_NEXT = _words("next|הבא|הבאה|הקרוב|הקרובה|القادم|القادمه|المقبل|المقبله|القادمة|المقبلة")
_BY = _words("by|until|till|due|before|עד|לפני|حتى|قبل|بحلول")
_WEEK_WORDS = _words("week|שבוע|الاسبوع|اسبوع")

# Longest alternatives first so "tomorrow" never loses to a shorter prefix.
_PUNCT = re.compile(r"[,;!?()\[\]{}\"“”«»]")


def _alt(words: list[str]) -> str:
    return "|".join(re.escape(w) for w in sorted(set(words), key=len, reverse=True))


def _tok(pattern: str) -> str:
    """Word boundary that also works for Hebrew/Arabic one-letter prefixes (ב, ל, ו, ה, ب, ل)."""
    return rf"(?<![^\W\d_]){pattern}(?![^\W\d_])"


_CLOCK = re.compile(r"(?<!\d)([01]?\d|2[0-3]):([0-5]\d)(?!\d)")
_AMPM = re.compile(r"(?<!\d)(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(am|pm)\b")
_ISO = re.compile(r"(?<!\d)(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)")
_NUMERIC = re.compile(
    r"(?<![\d:])(\d{1,2})\s*[./-]\s*(\d{1,2})(?:\s*[./-]\s*(\d{2}|\d{4}))?(?![\d:])"
)
_DAY_MONTH = re.compile(
    rf"(?<!\d)(\d{{1,2}})(?:st|nd|rd|th)?\s*(?:of\s+)?(?:ב|ל)?({_alt(list(_MONTHS))})\b"
)
_MONTH_DAY = re.compile(rf"\b({_alt(list(_MONTHS))})\s+(\d{{1,2}})(?:st|nd|rd|th)?(?!\d)")
_OFFSET = [
    re.compile(r"\bin\s+(\d{1,3})\s+(day|days|week|weeks)\b"),
    re.compile(r"בעוד\s+(\d{1,3})\s+(ימים|שבועות)"),
    re.compile(r"بعد\s+(\d{1,3})\s+(ايام|يوم|اسابيع|اسبوع)"),
]


def _time_in(text: str) -> time | None:
    m = _CLOCK.search(text)
    if m:
        return time(int(m[1]), int(m[2]))
    m = _AMPM.search(text)
    if m:
        h = int(m[1]) % 12 + (12 if m[3] == "pm" else 0)
        return time(h, int(m[2] or 0))
    return None


def _safe_date(y: int, m: int, d: int) -> date | None:
    try:
        return date(y, m, d)
    except ValueError:
        return None


def _next_year_on_or_after(m: int, d: int, today: date) -> date | None:
    for y in (today.year, today.year + 1, today.year + 2):  # 29 Feb needs a leap year
        cand = _safe_date(y, m, d)
        if cand is not None and cand >= today:
            return cand
    return None


def _weekday_of(text: str) -> int | None:
    """The weekday named in ``text`` (Hebrew weekdays need ``יום``, except Shabbat)."""
    for idx, names in _WEEKDAYS:
        for name in names:
            if any("֐" <= c <= "׿" for c in name):
                if name == "שבת":
                    pat = _tok(rf"(?:[בלמוהש])?{name}")
                else:
                    pat = rf"(?<![^\W\d_])(?:[בלמוהש])?יום\s+{name}(?![^\W\d_])"
            elif any("؀" <= c <= "ۿ" for c in name):
                core = name[2:] if name.startswith("ال") else name
                pat = _tok(rf"(?:[بلو])?(?:ال)?{core}")
            else:
                pat = _tok(re.escape(name))
            if re.search(pat, text):
                return idx
    return None


def _has_word(text: str, words: list[str]) -> bool:
    return any(re.search(_tok(rf"(?:ו|ב|ל|מ|ה|ש)?{re.escape(w)}"), text) for w in words)


# --- resolution ------------------------------------------------------------------------------
def resolve_date(text: str, today: date, *, week_start: int = 0) -> DateResolution | None:
    """Resolve a date phrase relative to ``today``; ``None`` when it cannot be done reliably.

    ``week_start`` is 0 for Monday ... 6 for Sunday. Never raises.
    """
    try:
        return _resolve(text, today, week_start)
    except (ValueError, OverflowError):  # out-of-range arithmetic: refuse, never guess
        return None


def _resolve(raw: str, today: date, week_start: int) -> DateResolution | None:
    t = _PUNCT.sub(" ", normalize(raw))
    t = re.sub(r"\s+", " ", t).strip()
    if not t:
        return None
    clock = _time_in(raw.casefold())

    # explicit dates first (they contain digits and are the least ambiguous)
    m = _ISO.search(t)
    if m:
        d = _safe_date(int(m[1]), int(m[2]), int(m[3]))
        return DateResolution(d, "iso", time=clock, matched=m[0]) if d else None
    m = _DAY_MONTH.search(t) or None
    if m:
        d = _next_year_on_or_after(_MONTHS[m[2]], int(m[1]), today)
        explicit_year = re.search(rf"{re.escape(m[0])}\s*,?\s*(\d{{4}})", t)
        if explicit_year:
            d = _safe_date(int(explicit_year[1]), _MONTHS[m[2]], int(m[1]))
            return DateResolution(d, "named_month", time=clock, matched=m[0]) if d else None
        return (
            DateResolution(d, "named_month", time=clock, inferred_year=True, matched=m[0])
            if d
            else None
        )
    m = _MONTH_DAY.search(t)
    if m:
        explicit_year = re.search(rf"{re.escape(m[0])}\s*,?\s*(\d{{4}})", t)
        if explicit_year:
            d = _safe_date(int(explicit_year[1]), _MONTHS[m[1]], int(m[2]))
            return DateResolution(d, "named_month", time=clock, matched=m[0]) if d else None
        d = _next_year_on_or_after(_MONTHS[m[1]], int(m[2]), today)
        return (
            DateResolution(d, "named_month", time=clock, inferred_year=True, matched=m[0])
            if d
            else None
        )
    t_nodigit_clock = _CLOCK.sub(" ", t)
    m = _NUMERIC.search(t_nodigit_clock)
    if m:
        a, b, y = int(m[1]), int(m[2]), m[3]
        if not (1 <= b <= 12 and 1 <= a <= 31):
            return None  # day-first only: 12/31 is not a date here
        ambiguous = a <= 12 and a != b
        if y:
            year = int(y) + (2000 if len(y) == 2 else 0)
            d = _safe_date(year, b, a)
            return DateResolution(d, "numeric", ambiguous, clock, matched=m[0]) if d else None
        d = _next_year_on_or_after(b, a, today)
        return (
            DateResolution(d, "numeric", ambiguous, clock, inferred_year=True, matched=m[0])
            if d
            else None
        )

    for pat in _OFFSET:
        m = pat.search(t)
        if m:
            n = int(m[1])
            weeks = m[2] in ("week", "weeks", "שבועות", "اسابيع", "اسبوع")
            return DateResolution(
                today + timedelta(days=n * (7 if weeks else 1)), "offset", time=clock, matched=m[0]
            )
    if "בעוד יומיים" in t or "بعد يومين" in t:
        return DateResolution(
            today + timedelta(days=2), "offset", time=clock, matched="in two days"
        )

    # relative words (the longer phrase first: "day after tomorrow" contains "tomorrow")
    if _has_word(t, _DAY_AFTER):
        return DateResolution(today + timedelta(days=2), "relative", time=clock)
    if _has_word(t, _TOMORROW):
        return DateResolution(today + timedelta(days=1), "relative", time=clock)
    if _has_word(t, _TODAY):
        return DateResolution(today, "relative", time=clock)

    nxt = _has_word(t, _NEXT)
    week_word = _has_word(t, _WEEK_WORDS)
    idx = _weekday_of(t)
    next_week_start = today + timedelta(days=7 - ((today.weekday() - week_start) % 7))
    if idx is not None and nxt and week_word:  # "Friday next week"
        d = next_week_start + timedelta(days=(idx - week_start) % 7)
        return DateResolution(d, "weekday", False, clock)
    if idx is not None:
        delta = (idx - today.weekday()) % 7
        if delta == 0 and not _has_word(t, _BY):
            delta = 7  # "on Friday" said on a Friday means the next one; "by Friday" is today
        return DateResolution(today + timedelta(days=delta), "weekday", nxt, clock)
    if nxt and week_word:
        return DateResolution(
            next_week_start, "week", True, None, span_end=next_week_start + timedelta(days=6)
        )
    return None


# --- checking a model's date -----------------------------------------------------------------
Verdict = Literal["confirmed", "corrected", "ambiguous", "unresolved"]


def reconcile(
    date_text: str, model_date: date | None, today: date, *, week_start: int = 0
) -> tuple[Verdict, DateResolution | None]:
    """Compare a model date with what the phrase deterministically means.

    ``confirmed``: same date; ``corrected``: the phrase is unambiguous and differs (use the
    resolver's date); ``ambiguous``: phrase has several readings (use ``unverified`` handling);
    ``unresolved``: the resolver does not understand the phrase.
    """
    res = resolve_date(date_text, today, week_start=week_start)
    if res is None:
        return "unresolved", None
    if res.ambiguous or res.span_end is not None:
        return "ambiguous", res
    if model_date is not None and model_date == res.date:
        return "confirmed", res
    return "corrected", res
