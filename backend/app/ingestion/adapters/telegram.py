"""Telegram Desktop JSON export (``result.json``) import.

The user exports a chat with Telegram Desktop (Settings > Advanced > Export Telegram data, JSON).
Both a single-chat export (top-level ``messages``) and a full export (``chats.list[]``) are read.
Service messages are skipped; text given as a list of strings and entity objects is flattened to
plain text (links keep their visible text only). Message text is untrusted data.
"""

import json
from datetime import UTC, datetime
from typing import Any

from app.domain.recurrence import get_zone
from app.ingestion.adapters.chat import (
    MAX_MESSAGE_CHARS,
    ChatMessage,
    build_items,
    chat_title,
    finish,
)
from app.ingestion.adapters.text import decode_text
from app.ingestion.base import ImportedItem, ImportMeta, IngestError, clean_label, clean_text

MAX_MESSAGES = 500_000
MAX_CHATS = 200


def _flatten(value: Any) -> str:
    if isinstance(value, str):
        return value
    if isinstance(value, list):
        return "".join(
            p if isinstance(p, str) else str(p.get("text", "")) if isinstance(p, dict) else ""
            for p in value
        )
    return ""


class TelegramJsonAdapter:
    kind = "telegram_json"
    display_name = "Telegram JSON export"
    capabilities = frozenset({"text", "binary"})
    extensions = (".json",)

    def parse(self, data: bytes | str, meta: ImportMeta) -> list[ImportedItem]:
        text = decode_text(data) if isinstance(data, bytes) else data
        try:
            doc = json.loads(text)
        except (ValueError, RecursionError) as exc:
            raise IngestError("parse_failed", "The file is not valid JSON.") from exc
        chats = self._chats(doc)
        if not chats:
            raise IngestError("not_a_telegram_export", "This is not a Telegram chat export.")
        zone = get_zone(meta.user_zone)
        warnings: list[str] = []
        items: list[ImportedItem] = []
        total = 0
        for n, chat in enumerate(chats[:MAX_CHATS]):
            meta.limits.check_time()
            name = clean_label(str(chat.get("name") or ""), 120)
            title = name or chat_title(meta.label, "Telegram chat")
            messages: list[ChatMessage] = []
            for m in chat["messages"]:
                total += 1
                if total > MAX_MESSAGES:
                    warnings.append("message_limit_reached")
                    break
                if total % 2_000 == 0:
                    meta.limits.check_time()
                parsed = self._message(m, zone)
                if parsed is not None:
                    messages.append(parsed)
            key = f"{chat.get('id', '')}:{name or n}"
            label = f"Telegram chat with {title}"
            items.extend(build_items("telegram", key, label, messages, meta, warnings))
            if total > MAX_MESSAGES:
                break
        if len(chats) > MAX_CHATS:
            warnings.append("chat_limit_reached")
        return finish(items, warnings)

    @staticmethod
    def _chats(doc: Any) -> list[dict[str, Any]]:
        if not isinstance(doc, dict):
            return []
        if isinstance(doc.get("messages"), list):
            return [doc]
        chats = doc.get("chats")
        listing = chats.get("list") if isinstance(chats, dict) else None
        if isinstance(listing, list):
            return [
                c for c in listing if isinstance(c, dict) and isinstance(c.get("messages"), list)
            ]
        return []

    @staticmethod
    def _message(m: Any, zone: Any) -> ChatMessage | None:
        if not isinstance(m, dict) or m.get("type") != "message":
            return None
        body = _flatten(m.get("text")).strip()
        if not body:
            return None
        at: datetime | None = None
        unix = m.get("date_unixtime")
        try:
            if isinstance(unix, str) and unix.isdigit():
                at = datetime.fromtimestamp(int(unix), tz=UTC)
            elif isinstance(m.get("date"), str):
                naive = datetime.fromisoformat(m["date"])
                at = (naive if naive.tzinfo else naive.replace(tzinfo=zone)).astimezone(UTC)
        except (ValueError, OverflowError, OSError):
            return None
        if at is None:
            return None
        sender = clean_label(str(m.get("from") or ""), 100)
        text, _ = clean_text(body, MAX_MESSAGE_CHARS)
        return ChatMessage(at=at, sender=sender, text=text)
