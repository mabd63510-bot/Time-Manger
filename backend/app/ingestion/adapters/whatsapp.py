"""WhatsApp chat export (.txt) import.

WhatsApp has no official API for reading personal chats, so the user's own "Export chat" file is the
supported path (docs/INTEGRATIONS.md, R-124). Android (``31/12/2023, 21:41 - Name: text``) and iOS
(``[31/12/2023, 21:41:05] Name: text``) layouts are read, including 12-hour clocks, dotted/dashed
dates and the invisible marks WhatsApp inserts. Day/month order is detected from the data; when
every date is ambiguous day-first is assumed and a warning is reported. System messages and media
placeholders are dropped (counted as warnings). Message text is untrusted data.
"""

import re
from datetime import UTC, datetime
from zoneinfo import ZoneInfo

from app.domain.recurrence import get_zone
from app.ingestion.adapters.chat import (
    MAX_MESSAGE_CHARS,
    ChatMessage,
    build_items,
    chat_title,
    finish,
)
from app.ingestion.adapters.text import decode_text
from app.ingestion.base import ImportedItem, ImportMeta, IngestError, clean_text

_DATE = r"(\d{1,4})[/.\-](\d{1,2})[/.\-](\d{1,4})"
_TIME = r"(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?(?:\s?([AaPp])\.?[Mm]\.?)?"
ANDROID = re.compile(rf"^{_DATE},?\s+{_TIME}\s+[-\u2013]\s+(.*)$")
IOS = re.compile(rf"^\[{_DATE},?\s+{_TIME}\]\s+(.*)$")
_INVISIBLE = dict.fromkeys(map(ord, "\u200e\u200f\u202a\u202b\u202c\u202d\u202e\ufeff"))
_SPACES = {0x202F: " ", 0x00A0: " "}
_MEDIA = re.compile(
    r"^(<media omitted>|<attached: .*>|(image|video|audio|sticker|gif|document|contact card|"
    r"voice call|video call) omitted|.* \(file attached\))$",
    re.IGNORECASE,
)
MAX_MESSAGE_LINES = 2_000  # continuation lines kept per message
_SYSTEM_MARKERS = (
    "messages and calls are end-to-end encrypted",
    "this message was deleted",
    "you deleted this message",
)


def _normalize(line: str) -> str:
    return line.translate(_INVISIBLE).translate(_SPACES)


def _match(line: str) -> re.Match[str] | None:
    return ANDROID.match(line) or IOS.match(line)


def looks_like_whatsapp(head: bytes) -> bool:
    """True if the first lines of an upload look like a WhatsApp export (used to route .txt)."""
    try:
        text = head.decode("utf-16" if head.startswith((b"\xff\xfe", b"\xfe\xff")) else "utf-8-sig")
    except UnicodeDecodeError:
        text = head.decode("utf-8-sig", errors="ignore")
    hits = 0
    for line in text.splitlines()[:30]:
        if _match(_normalize(line)):
            hits += 1
            if hits >= 2:
                return True
    return False


def _split_sender(rest: str) -> tuple[str, str] | None:
    """``Name: text`` -> (name, text); None for a system message (no sender)."""
    name, sep, body = rest.partition(": ")
    if not sep or not name or len(name) > 100:
        return None
    return name.strip(), body


class WhatsAppChatAdapter:
    kind = "whatsapp_chat"
    display_name = "WhatsApp chat export"
    capabilities = frozenset({"text", "binary"})
    extensions: tuple[str, ...] = ()  # .txt is routed here by content (see files.validate_upload)

    def parse(self, data: bytes | str, meta: ImportMeta) -> list[ImportedItem]:
        text = decode_text(data) if isinstance(data, bytes) else data
        lim = meta.limits
        warnings: list[str] = []
        current: list[str] | None = None
        size = 0  # running length of the current message (no re-summing per line)
        entries: list[tuple[tuple[str, str, str], tuple[str, str, str, str], list[str]]] = []
        for n, line in enumerate(text.split("\n")):
            if n % 5_000 == 0:
                lim.check_time()
            line = _normalize(line.rstrip("\r"))
            m = _match(line)
            if m:
                g = m.groups()
                current = [g[7]]
                size = len(g[7])
                entries.append(((g[0], g[1], g[2]), (g[3], g[4], g[5] or "", g[6] or ""), current))
            elif (
                current is not None
                and size < MAX_MESSAGE_CHARS
                and len(current) < MAX_MESSAGE_LINES
            ):
                current.append(line)
                size += len(line) + 1
        if not entries:
            raise IngestError("not_a_whatsapp_export", "This does not look like a WhatsApp export.")
        order = self._date_order([e[0] for e in entries], warnings)
        zone = get_zone(meta.user_zone)
        messages: list[ChatMessage] = []
        skipped_system = skipped_media = bad_dates = 0
        for date_parts, time_parts, lines in entries:
            at = self._timestamp(date_parts, time_parts, order, zone)
            if at is None:
                bad_dates += 1
                continue
            body, _ = clean_text("\n".join(lines).strip(), MAX_MESSAGE_CHARS)
            split = _split_sender(body)
            if split is None or any(mk in body.lower() for mk in _SYSTEM_MARKERS):
                skipped_system += 1
                continue
            sender, msg = split
            if not msg.strip() or _MEDIA.match(msg.strip()):
                skipped_media += 1
                continue
            messages.append(ChatMessage(at=at, sender=sender, text=msg.strip()))
        if skipped_system:
            warnings.append("system_messages_skipped")
        if skipped_media:
            warnings.append("media_placeholders_skipped")
        if bad_dates:
            warnings.append("unreadable_timestamps_skipped")
        title = chat_title(meta.label, "WhatsApp chat", "WhatsApp Chat with ", "WhatsApp Chat - ")
        label = f"WhatsApp chat with {title}"
        items = build_items("whatsapp", title, label, messages, meta, warnings)
        return finish(items, warnings)

    @staticmethod
    def _date_order(dates: list[tuple[str, str, str]], warnings: list[str]) -> str:
        """``ymd``, ``dmy`` or ``mdy`` from the data (a part above 12 cannot be a month)."""
        if any(len(a) == 4 for a, _, _ in dates):
            return "ymd"
        if any(int(a) > 12 for a, _, _ in dates):
            return "dmy"
        if any(int(b) > 12 for _, b, _ in dates):
            return "mdy"
        warnings.append("date_order_ambiguous")
        return "dmy"

    @staticmethod
    def _timestamp(
        date_parts: tuple[str, str, str],
        time_parts: tuple[str, str, str, str],
        order: str,
        zone: ZoneInfo,
    ) -> datetime | None:
        a, b, c = (int(x) for x in date_parts)
        year, month, day = {"ymd": (a, b, c), "dmy": (c, b, a), "mdy": (c, a, b)}[order]
        if year < 100:
            year += 2000
        hour, minute = int(time_parts[0]), int(time_parts[1])
        second = int(time_parts[2]) if time_parts[2] else 0
        ampm = time_parts[3].lower()
        if ampm:
            if not 1 <= hour <= 12:
                return None
            hour = hour % 12 + (12 if ampm == "p" else 0)
        try:
            return datetime(year, month, day, hour, minute, second, tzinfo=zone).astimezone(UTC)
        except (ValueError, OverflowError):
            return None
