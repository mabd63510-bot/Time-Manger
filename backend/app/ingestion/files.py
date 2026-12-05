"""Upload validation: extension allow-list plus magic-byte and structure checks.

The client's file name is only a display label and an extension hint. It is never used to build a
path (the app does not store uploaded files at all). A file must *be* what its extension claims.
"""

import io
import zipfile

from app.ingestion.adapters.whatsapp import looks_like_whatsapp
from app.ingestion.base import IngestError
from app.ingestion.registry import EXTENSION_TO_ADAPTER

BOM_WS = b"\xef\xbb\xbf \t\r\n"
PDF_MAGIC = b"%PDF-"
ZIP_MAGIC = b"PK\x03\x04"
ZIP_PARTS = {
    "docx": "word/document.xml",
    "xlsx": "xl/workbook.xml",
    "pptx": "ppt/presentation.xml",
}
MAX_ZIP_ENTRIES = 10_000
MAX_ZIP_UNCOMPRESSED = 50 * 1024 * 1024
MAX_ZIP_PART = 25 * 1024 * 1024
MAX_ZIP_RATIO = 200  # compressed -> uncompressed, per entry above 1 MB


def extension_of(name: str) -> str:
    base = name.replace("\\", "/").rsplit("/", 1)[-1].lower()
    return "." + base.rsplit(".", 1)[-1] if "." in base else ""


def _mismatch() -> IngestError:
    return IngestError("file_type_mismatch", "The file content does not match its extension.", 415)


def _check_zip(data: bytes, kind: str) -> None:
    if not data.startswith(ZIP_MAGIC):
        raise _mismatch()
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as zf:
            infos = zf.infolist()
            names = {i.filename for i in infos}
            if len(infos) > MAX_ZIP_ENTRIES:
                raise IngestError("archive_too_large", "The file has too many parts.", 413)
            total = sum(i.file_size for i in infos)
            if total > MAX_ZIP_UNCOMPRESSED:
                raise IngestError("archive_too_large", "The file expands to too much data.", 413)
            for i in infos:
                if i.file_size > MAX_ZIP_PART:
                    raise IngestError("archive_too_large", "A part of the file is too large.", 413)
                if i.file_size > 1_048_576 and i.file_size > MAX_ZIP_RATIO * max(
                    i.compress_size, 1
                ):
                    raise IngestError("archive_too_large", "Suspicious compression ratio.", 413)
    except zipfile.BadZipFile as exc:
        raise _mismatch() from exc
    if "[Content_Types].xml" not in names or ZIP_PARTS[kind] not in names:
        raise _mismatch()


def validate_upload(data: bytes, filename: str) -> str:
    """Return the adapter kind for an upload or raise ``IngestError`` (415 / 422)."""
    kind = EXTENSION_TO_ADAPTER.get(extension_of(filename))
    if kind is None:
        raise IngestError(
            "unsupported_file_type",
            "Supported files: .txt .md .pdf .docx .xlsx .pptx .ics .json (Telegram) .wav",
            415,
        )
    if not data:
        raise IngestError("empty_input", "The file is empty.", 422)
    if kind == "pdf":
        if not data.startswith(PDF_MAGIC):
            raise _mismatch()
    elif kind in ZIP_PARTS:
        _check_zip(data, kind)
    elif kind == "ics":
        head = data[:512].lstrip(b"\xef\xbb\xbf \t\r\n").upper()
        if not head.startswith(b"BEGIN:VCALENDAR"):
            raise _mismatch()
    elif kind == "telegram_json":
        if not data[:512].lstrip(BOM_WS).startswith(b"{"):
            raise _mismatch()
    elif kind == "audio_wav":
        if not (data[:4] == b"RIFF" and data[8:12] == b"WAVE"):
            raise _mismatch()
    elif data.startswith((PDF_MAGIC, ZIP_MAGIC)):  # text_file: refuse disguised binaries
        raise _mismatch()
    elif kind == "text_file" and looks_like_whatsapp(data[:8192]):
        return "whatsapp_chat"  # a chat export is a .txt: routed by its content
    return kind
