"""Shared grouping for chat exports (WhatsApp, Telegram): messages become one text item per ISO
week of a chat, so a long chat does not flood the AI Inbox with one entry per message.

The item id includes a hash of the week's text: re-importing the same export is a duplicate, and an
updated export only adds the weeks whose content changed.
"""

from collections import defaultdict
from dataclasses import dataclass, replace
from datetime import UTC, datetime

from app.ingestion.base import ImportedItem, ImportMeta, clean_label, clean_text, sha256_hex

MAX_ITEM_CHARS = 200_000
MAX_MESSAGE_CHARS = 20_000


@dataclass(frozen=True)
class ChatMessage:
    at: datetime  # aware
    sender: str
    text: str


def chat_title(label: str, default: str, *prefixes: str) -> str:
    """A display name for the chat from the file name (``WhatsApp Chat with Sam.txt`` -> Sam)."""
    name = clean_label(label, 120)
    for suffix in (".txt", ".json"):
        if name.lower().endswith(suffix):
            name = name[: -len(suffix)]
    for prefix in prefixes:
        if name.lower().startswith(prefix.lower()):
            name = name[len(prefix) :]
    name = name.strip(" _-")
    return name or default


def build_items(
    prefix: str,
    key_source: str,
    title: str,
    messages: list[ChatMessage],
    meta: ImportMeta,
    warnings: list[str],
) -> list[ImportedItem]:
    if not messages:
        return []
    chat_key = sha256_hex(key_source)[:10]
    weeks: dict[tuple[int, int], list[ChatMessage]] = defaultdict(list)
    for m in messages:
        iso = m.at.astimezone(UTC).isocalendar()
        weeks[(iso.year, iso.week)].append(m)
    items: list[ImportedItem] = []
    max_items = meta.limits.max_events
    for n, ((year, week), group) in enumerate(sorted(weeks.items())):
        if n % 50 == 0:
            meta.limits.check_time()
        if len(items) >= max_items:
            warnings.append("item_limit_reached")
            break
        group.sort(key=lambda m: m.at)
        # A day header with slashes (``2026/05/31``) and a time-only prefix per message: the
        # deterministic extractor proposes a task only for a line holding exactly one literal
        # ISO date, so a per-line ISO timestamp would hide every real date in the text.
        lines: list[str] = []
        day = ""
        for m in group:
            at = m.at.astimezone(UTC)
            if at.strftime("%Y/%m/%d") != day:
                day = at.strftime("%Y/%m/%d")
                lines.append(f"== {day} (UTC) ==")
            who = f"{m.sender}: " if m.sender else ""
            lines.append(f"[{at:%H:%M}] {who}{m.text}")
        text, truncated = clean_text("\n".join(lines), min(MAX_ITEM_CHARS, meta.limits.max_chars))
        digest = sha256_hex(text)
        items.append(
            ImportedItem(
                kind="text",
                title=clean_label(f"{title} - {year}-W{week:02d}", 300),
                text=text,
                external_id=f"{prefix}:{chat_key}:{year}-W{week:02d}:{digest[:12]}",
                content_hash=digest,
                mime="text/plain",
                truncated=truncated,
                original_created_at=group[0].at.astimezone(UTC),
                warnings=("item_truncated",) if truncated else (),
            )
        )
    return items


def finish(items: list[ImportedItem], warnings: list[str]) -> list[ImportedItem]:
    """Attach the import-level warnings to the first item (or a marker if nothing was found)."""
    unique = tuple(dict.fromkeys(warnings))
    if not items:
        return [ImportedItem(kind="skipped", title="", warnings=unique or ("no_messages",))]
    items[0] = replace(items[0], warnings=tuple(dict.fromkeys([*items[0].warnings, *unique])))
    return items
