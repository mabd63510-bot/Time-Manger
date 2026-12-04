"""DOCX, XLSX and PPTX text extraction (python-docx, openpyxl read-only, python-pptx)."""

import io
import logging
from collections.abc import Iterator

from app.ingestion.base import (
    ImportedItem,
    ImportMeta,
    IngestError,
    Limits,
    clean_label,
    clean_text,
)

log = logging.getLogger("time_manger")
TICK = 200  # check the clock every N units of work


class _Collector:
    """Accumulates lines up to the character limit and checks time periodically."""

    def __init__(self, lim: Limits) -> None:
        self.lim = lim
        self.lines: list[str] = []
        self.size = 0
        self.full = False
        self.n = 0

    def add(self, line: str) -> bool:
        self.n += 1
        if self.n % TICK == 0:
            self.lim.check_time()
        if self.full:
            return False
        self.lines.append(line)
        self.size += len(line) + 1
        if self.size > self.lim.max_chars:
            self.full = True
        return not self.full

    def text(self) -> tuple[str, bool]:
        text, cut = clean_text("\n".join(self.lines), self.lim.max_chars)
        return text, cut or self.full


def _fail(kind: str, exc: Exception) -> IngestError:
    log.warning("%s parse failed: %s", kind, type(exc).__name__)
    return IngestError("parse_failed", f"The {kind} file could not be read.")


class DocxAdapter:
    kind = "docx"
    display_name = "Word document"
    capabilities = frozenset({"text", "document", "binary"})
    extensions = (".docx",)
    MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"

    def parse(self, data: bytes | str, meta: ImportMeta) -> list[ImportedItem]:
        assert isinstance(data, bytes)
        from docx import Document

        col = _Collector(meta.limits)
        try:
            doc = Document(io.BytesIO(data))
            for para in doc.paragraphs:
                if not col.add(para.text):
                    break
            for table in doc.tables:
                for row in table.rows:
                    if not col.add("\t".join(c.text for c in row.cells)):
                        break
        except IngestError:
            raise
        except Exception as exc:  # noqa: BLE001
            raise _fail("DOCX", exc) from exc
        text, truncated = col.text()
        return [
            ImportedItem(
                kind="document",
                title=clean_label(meta.label) or "Document",
                text=text,
                mime=self.MIME,
                truncated=truncated,
            )  # fmt: skip
        ]


class XlsxAdapter:
    kind = "xlsx"
    display_name = "Excel workbook"
    capabilities = frozenset({"text", "document", "binary"})
    extensions = (".xlsx",)
    MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    MAX_ROWS = 50_000

    def parse(self, data: bytes | str, meta: ImportMeta) -> list[ImportedItem]:
        assert isinstance(data, bytes)
        from openpyxl import load_workbook

        col = _Collector(meta.limits)
        warnings: tuple[str, ...] = ()
        wb = None
        try:
            wb = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
            sheets = wb.worksheets
            if len(sheets) > meta.limits.max_pages:
                warnings = ("page_limit_reached",)
            for ws in sheets[: meta.limits.max_pages]:
                col.add(f"# {ws.title}")
                for index, row in enumerate(ws.iter_rows(values_only=True)):
                    if index >= self.MAX_ROWS:
                        warnings = ("row_limit_reached",)
                        break
                    cells = ["" if v is None else str(v) for v in row]
                    if any(cells) and not col.add("\t".join(cells).rstrip("\t")):
                        break
        except IngestError:
            raise
        except Exception as exc:  # noqa: BLE001
            raise _fail("XLSX", exc) from exc
        finally:
            if wb is not None:
                wb.close()
        text, truncated = col.text()
        return [
            ImportedItem(
                kind="document",
                title=clean_label(meta.label) or "Workbook",
                text=text,
                mime=self.MIME,
                truncated=truncated or bool(warnings),
                warnings=warnings,
            )  # fmt: skip
        ]


class PptxAdapter:
    kind = "pptx"
    display_name = "PowerPoint presentation"
    capabilities = frozenset({"text", "document", "binary"})
    extensions = (".pptx",)
    MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation"

    @staticmethod
    def _shape_texts(shapes) -> Iterator[str]:  # noqa: ANN001
        for shape in shapes:
            if getattr(shape, "has_text_frame", False) and shape.has_text_frame:
                yield shape.text_frame.text
            if getattr(shape, "has_table", False) and shape.has_table:
                for row in shape.table.rows:
                    yield "\t".join(c.text for c in row.cells)
            if hasattr(shape, "shapes"):  # group shape
                yield from PptxAdapter._shape_texts(shape.shapes)

    def parse(self, data: bytes | str, meta: ImportMeta) -> list[ImportedItem]:
        assert isinstance(data, bytes)
        from pptx import Presentation

        col = _Collector(meta.limits)
        try:
            prs = Presentation(io.BytesIO(data))
            slides = list(prs.slides)
            for number, slide in enumerate(slides[: meta.limits.max_pages], start=1):
                col.add(f"# Slide {number}")
                for text in self._shape_texts(slide.shapes):
                    col.add(text)
                if slide.has_notes_slide:
                    col.add(slide.notes_slide.notes_text_frame.text)
        except IngestError:
            raise
        except Exception as exc:  # noqa: BLE001
            raise _fail("PPTX", exc) from exc
        text, truncated = col.text()
        warn = ("page_limit_reached",) if len(slides) > meta.limits.max_pages else ()
        return [
            ImportedItem(
                kind="document",
                title=clean_label(meta.label) or "Presentation",
                text=text,
                mime=self.MIME,
                page_count=len(slides),
                truncated=truncated or bool(warn),
                warnings=warn,
            )  # fmt: skip
        ]
