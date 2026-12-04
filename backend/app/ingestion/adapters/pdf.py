"""PDF text extraction with pypdf (no OCR). Encrypted files are refused."""

import io
import logging

from pypdf import PdfReader

from app.ingestion.base import ImportedItem, ImportMeta, IngestError, clean_label, clean_text

log = logging.getLogger("time_manger")


class PdfAdapter:
    kind = "pdf"
    display_name = "PDF document"
    capabilities = frozenset({"text", "document", "binary"})
    extensions = (".pdf",)

    def parse(self, data: bytes | str, meta: ImportMeta) -> list[ImportedItem]:
        assert isinstance(data, bytes)
        lim = meta.limits
        try:
            reader = PdfReader(io.BytesIO(data), strict=False)
            if reader.is_encrypted:
                raise IngestError("encrypted_file", "Encrypted PDF files are not supported.")
            total = len(reader.pages)
            parts: list[str] = []
            size = 0
            truncated = total > lim.max_pages
            for index in range(min(total, lim.max_pages)):
                lim.check_time()
                parts.append(reader.pages[index].extract_text() or "")
                size += len(parts[-1])
                if size > lim.max_chars:
                    truncated = True
                    break
        except IngestError:
            raise
        except Exception as exc:  # noqa: BLE001 - library errors vary; never leak their text
            log.warning("PDF parse failed: %s", type(exc).__name__)
            raise IngestError("parse_failed", "The PDF could not be read.") from exc
        text, cut = clean_text("\n\n".join(parts), lim.max_chars)
        warnings = ("page_limit_reached",) if total > lim.max_pages else ()
        return [
            ImportedItem(
                kind="document",
                title=clean_label(meta.label) or "PDF",
                text=text,
                mime="application/pdf",
                page_count=total,
                truncated=truncated or cut,
                warnings=warnings,
            )  # fmt: skip
        ]
