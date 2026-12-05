"""Adapter registry. A new source is a new adapter registered here (no business-logic changes)."""

from app.ingestion.adapters.audio import AudioWavAdapter
from app.ingestion.adapters.ics import IcsAdapter
from app.ingestion.adapters.ics_feed import IcsFeedAdapter
from app.ingestion.adapters.office import DocxAdapter, PptxAdapter, XlsxAdapter
from app.ingestion.adapters.pdf import PdfAdapter
from app.ingestion.adapters.telegram import TelegramJsonAdapter
from app.ingestion.adapters.text import ManualAdapter, PastedTextAdapter, TextFileAdapter
from app.ingestion.adapters.web import WebPageAdapter
from app.ingestion.adapters.whatsapp import WhatsAppChatAdapter
from app.ingestion.base import Adapter

ADAPTERS: dict[str, Adapter] = {
    a.kind: a
    for a in (
        ManualAdapter(), PastedTextAdapter(), TextFileAdapter(), PdfAdapter(),
        DocxAdapter(), XlsxAdapter(), PptxAdapter(), IcsAdapter(), IcsFeedAdapter(),
        WebPageAdapter(), WhatsAppChatAdapter(), TelegramJsonAdapter(), AudioWavAdapter(),
    )
}  # fmt: skip
EXTENSION_TO_ADAPTER = {ext: a.kind for a in ADAPTERS.values() for ext in a.extensions}
TEXT_ONLY = ("manual", "pasted_text")


def get_adapter(kind: str) -> Adapter:
    return ADAPTERS[kind]
