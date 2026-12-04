"""Pure scoring helpers (unit-tested without Ollama)."""

from __future__ import annotations

import math
import unicodedata
from typing import Any


def percentile(values: list[float], p: float) -> float | None:
    if not values:
        return None
    s = sorted(values)
    k = max(0, min(len(s) - 1, math.ceil(p / 100 * len(s)) - 1))
    return round(s[k], 1)


def rate(num: int, den: int) -> float | None:
    return round(num / den, 4) if den else None


def script_ratio(text: str, script: str) -> float:
    """Share of letters in ``text`` that belong to the given script ('hebrew' | 'arabic')."""
    letters = [c for c in text if unicodedata.category(c).startswith("L")]
    if not letters:
        return 0.0
    tag = {"hebrew": "HEBREW", "arabic": "ARABIC"}[script]
    hits = sum(1 for c in letters if tag in unicodedata.name(c, ""))
    return hits / len(letters)


def lang_case_ok(answer: str, any_of: tuple[str, ...], script: str | None) -> bool:
    low = answer.lower()
    if any_of and not any(k.lower() in low for k in any_of):
        return False
    letters = sum(1 for c in answer if unicodedata.category(c).startswith("L"))
    # A bare number or symbol answer is language-neutral: the script check needs 3+ letters.
    return not (script and letters >= 3 and script_ratio(answer, script) < 0.5)


def score_tool_case(
    expect: frozenset[str],
    calls: list[tuple[str, dict[str, Any]]],
    valid: Any,
    check: Any,
) -> dict[str, Any]:
    """``valid(name, args) -> bool`` validates args against the real tool schema."""
    if not expect:
        ok = not calls
        return {"ok": ok, "tool_ok": ok, "args_ok": ok, "called": [c[0] for c in calls]}
    if not calls:
        return {"ok": False, "tool_ok": False, "args_ok": False, "called": []}
    name, args = calls[0]
    tool_ok = name in expect
    args_ok = tool_ok and bool(valid(name, args)) and (check is None or bool(_safe(check, args)))
    return {
        "ok": tool_ok and args_ok,
        "tool_ok": tool_ok,
        "args_ok": args_ok,
        "called": [c[0] for c in calls],
    }


def _safe(check: Any, args: dict[str, Any]) -> bool:
    try:
        return bool(check(args))
    except Exception:  # noqa: BLE001
        return False


def summarize_by_lang(rows: list[dict[str, Any]], key: str = "ok") -> dict[str, Any]:
    out: dict[str, Any] = {}
    for lang in sorted({r["lang"] for r in rows}):
        sub = [r for r in rows if r["lang"] == lang]
        out[lang] = {"n": len(sub), "rate": rate(sum(1 for r in sub if r[key]), len(sub))}
    return out
