"""Adapter contract, limits and text hygiene shared by every importer.

Imported content is untrusted data: adapters only extract text/fields; nothing here (or anywhere
downstream) executes, evaluates or follows what the content says.
"""

import hashlib
import re
import time
import unicodedata
from dataclasses import dataclass, field
from datetime import datetime
from typing import Protocol, runtime_checkable


class IngestError(Exception):
    """A user-facing import failure with a stable machine code (never carries file content)."""

    status_code = 422

    def __init__(self, code: str, message: str, status_code: int | None = None) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.details: object = None
        if status_code is not None:
            self.status_code = status_code


@dataclass
class Limits:
    """Per-import resource limits, checked cooperatively between units of work."""

    max_pages: int = 300
    max_chars: int = 2_000_000
    max_events: int = 2_000
    timeout_seconds: float = 30.0
    started: float = field(default_factory=time.monotonic)

    def check_time(self) -> None:
        if time.monotonic() - self.started > self.timeout_seconds:
            raise IngestError("import_timeout", "The import took too long and was stopped.")


@dataclass
class ImportMeta:
    label: str = ""
    user_zone: str = "UTC"
    limits: Limits = field(default_factory=Limits)


@dataclass(frozen=True)
class ImportedEvent:
    title: str
    start_at: datetime
    end_at: datetime
    all_day: bool = False
    location: str | None = None
    description: str = ""
    recurrence_rule: str | None = None
    timezone: str | None = None


@dataclass(frozen=True)
class ImportedItem:
    """One unit extracted from an import. ``kind`` is ``document``, ``text`` or ``event``."""

    kind: str
    title: str
    text: str = ""
    external_id: str | None = None
    content_hash: str | None = None  # None: the runner hashes the whole input
    mime: str = ""
    page_count: int | None = None
    truncated: bool = False
    original_created_at: datetime | None = None
    event: ImportedEvent | None = None
    warnings: tuple[str, ...] = ()


@runtime_checkable
class Adapter(Protocol):
    """Contract for an information source. New source = new adapter implementing this."""

    kind: str  # stable id stored as the provenance "source"
    display_name: str
    capabilities: frozenset[str]  # subset of {"text","document","events","binary"}
    extensions: tuple[str, ...]  # accepted file extensions (empty: not a file adapter)

    def parse(self, data: bytes | str, meta: ImportMeta) -> list[ImportedItem]: ...


_CONTROL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]")
# Bidirectional embedding/override/isolate controls can spoof how text is displayed. Invisible
# characters that can hide instructions from a reader are stripped too: Unicode "tag" characters
# (U+E0000-E007F), zero-width space/joiners, word joiner, BOM/ZWNBSP and the Arabic letter mark
# (U+061C). LRM and RLM (U+200E/200F) are kept: they are legitimate in Hebrew and Arabic text.
_BIDI = re.compile(
    "[\u202a-\u202e\u2066-\u2069\u061c\u200b-\u200d\u2060\ufeff\U000e0000-\U000e007f]"
)


def sha256_hex(data: bytes | str) -> str:
    raw = data.encode("utf-8") if isinstance(data, str) else data
    return hashlib.sha256(raw).hexdigest()


def clean_text(text: str, max_chars: int) -> tuple[str, bool]:
    """Strip control and bidi-override characters, normalize newlines, cap the length."""
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = _BIDI.sub("", _CONTROL.sub("", text))
    if len(text) > max_chars:
        return text[:max_chars], True
    return text, False


def clean_label(value: str, max_chars: int = 200) -> str:
    """A display label (e.g. a client-supplied file name): single line, no path, no controls."""
    value = unicodedata.normalize("NFC", value).replace("\\", "/").rsplit("/", 1)[-1]
    value = _BIDI.sub("", _CONTROL.sub("", value))
    value = " ".join(value.split())
    return value[:max_chars]
