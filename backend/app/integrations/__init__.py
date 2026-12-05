"""Connector framework: how an information source is described, connected and reported.

A *connector* is the user-facing side of a source (status, permissions shown before connecting, the
connect flow). The *adapter* (``app.ingestion``) is the parser that turns what the source delivers
into ``ImportedItem`` objects for the AI Inbox. File and URL sources need no credentials and are
``ready``. Sources that need an owner-registered OAuth client or a user token (Google Calendar,
Microsoft Outlook, Notion, Moodle) are described here with their permissions and minimal read-only
scopes, report ``needs_credentials`` and refuse to connect until the owner supplies credentials;
when implemented, tokens go to the OS keychain only (``app.security.secrets``).
"""

from __future__ import annotations

import shutil
from dataclasses import dataclass, field
from typing import NoReturn

from app.ingestion.base import IngestError

STATUS_READY = "ready"
STATUS_NEEDS_CREDENTIALS = "needs_credentials"
STATUS_NOT_AVAILABLE = "not_available"


class RequiresOwnerCredentials(IngestError):
    """Raised by connect/sync of a connector whose provider credentials are not configured."""

    def __init__(self, connector_id: str) -> None:
        super().__init__(
            "requires_owner_credentials",
            "This source needs credentials that only the app owner can register with the "
            "provider. It cannot be connected yet.",
            409,
        )
        self.details = {"connector": connector_id}


@dataclass(frozen=True)
class Connector:
    id: str
    display_name: str
    kind: str  # "feed" | "url" | "file" | "oauth" | "token" | "engine"
    auth_type: str  # "none" | "oauth2_pkce" | "api_token"
    adapter: str | None  # the ingestion adapter that parses what it delivers
    required_permissions: tuple[str, ...] = ()
    scopes: tuple[str, ...] = ()  # minimal, read-only provider scopes (documentation)
    capabilities: frozenset[str] = field(default_factory=frozenset)
    fallback: str = ""  # what the user can do meanwhile (R-124)
    implemented: bool = True  # False: interface only, the flow is not built

    def connect(self) -> NoReturn:
        """Start the connection. Credential sources are not implemented until the owner provides
        provider credentials (OAuth client id / user token), so this refuses with a clear status."""
        if self.auth_type == "none":
            raise IngestError(
                "no_connection_needed", "This source needs no connection; use it directly.", 409
            )
        raise RequiresOwnerCredentials(self.id)

    def sync(self, cursor: str | None) -> NoReturn:
        raise RequiresOwnerCredentials(self.id)


CONNECTORS: dict[str, Connector] = {
    c.id: c
    for c in (
        Connector(
            "ics_feed",
            "Calendar feed (iCalendar URL)",
            "feed",
            "none",
            "ics_feed",
            ("Read one https calendar address you provide (treated as a secret)",),
            capabilities=frozenset({"pull_sync"}),
            fallback="Import the .ics file instead.",
        ),
        Connector(
            "url_page",
            "Web page",
            "url",
            "none",
            "url_page",
            ("Fetch one https page you provide, once",),
            capabilities=frozenset({"file_import"}),
            fallback="Paste the page text.",
        ),
        Connector(
            "whatsapp_chat",
            "WhatsApp chat export",
            "file",
            "none",
            "whatsapp_chat",
            ("Read the exported .txt chat file you choose",),
            capabilities=frozenset({"file_import"}),
            fallback="WhatsApp has no official API for personal chats: use Export chat.",
        ),
        Connector(
            "telegram_json",
            "Telegram export (JSON)",
            "file",
            "none",
            "telegram_json",
            ("Read the Telegram Desktop JSON export file you choose",),
            capabilities=frozenset({"file_import"}),
            fallback="Export the chat from Telegram Desktop as JSON.",
        ),
        Connector(
            "audio_wav",
            "Audio recording (WAV)",
            "engine",
            "none",
            "audio_wav",
            ("Transcribe the 16 kHz mono WAV file you choose, locally",),
            capabilities=frozenset({"file_import"}),
            fallback="Type or paste the text.",
        ),
        Connector(
            "ocr",
            "Scans and images (OCR)",
            "engine",
            "none",
            None,
            ("Read text from images you choose, locally",),
            capabilities=frozenset({"file_import"}),
            fallback="Paste the text, or use a PDF with selectable text.",
            implemented=False,
        ),
        Connector(
            "google_calendar",
            "Google Calendar",
            "oauth",
            "oauth2_pkce",
            None,
            ("Read your calendars and events (read only)",),
            scopes=("https://www.googleapis.com/auth/calendar.readonly",),
            capabilities=frozenset({"pull_sync"}),
            fallback="Subscribe to the calendar's secret iCal address as a feed.",
            implemented=False,
        ),
        Connector(
            "microsoft_outlook",
            "Microsoft Outlook (calendar)",
            "oauth",
            "oauth2_pkce",
            None,
            ("Read your calendar (read only)",),
            scopes=("Calendars.Read", "offline_access"),
            capabilities=frozenset({"pull_sync"}),
            fallback="Publish the calendar as an ICS link and subscribe to it, or import .ics.",
            implemented=False,
        ),
        Connector(
            "notion",
            "Notion",
            "oauth",
            "oauth2_pkce",
            None,
            ("Read only the pages you share with the integration",),
            capabilities=frozenset({"pull_sync"}),
            fallback="Export pages as Markdown and import the file.",
            implemented=False,
        ),
        Connector(
            "moodle",
            "Moodle (web services token)",
            "token",
            "api_token",
            None,
            ("Read your courses, deadlines and announcements with your own token",),
            capabilities=frozenset({"pull_sync"}),
            fallback="Subscribe to the Moodle calendar export address as a feed.",
            implemented=False,
        ),
    )
}


def connector_status(c: Connector, *, stt_available: bool, stt_detail: str) -> tuple[str, str]:
    """(status, detail) for the Integrations screen."""
    if c.id == "ocr":
        if shutil.which("tesseract") is None:
            return STATUS_NOT_AVAILABLE, "No OCR engine is installed on this computer."
        return STATUS_NOT_AVAILABLE, "An OCR engine was found, but OCR import is not built yet."
    if c.id == "audio_wav":
        if stt_available:
            return STATUS_READY, "Local speech recognition is ready."
        return STATUS_NOT_AVAILABLE, stt_detail or "Speech recognition is not configured."
    if c.auth_type != "none":
        return STATUS_NEEDS_CREDENTIALS, "Requires owner credentials; connecting is not available."
    return STATUS_READY, "No account or credentials needed."
