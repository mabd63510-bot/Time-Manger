"""Manual entry, pasted text and TXT/Markdown files."""

from app.ingestion.base import ImportedItem, ImportMeta, IngestError, clean_label, clean_text

BOMS = (b"\xff\xfe", b"\xfe\xff")


def decode_text(data: bytes) -> str:
    """Decode UTF-8 (with or without BOM) or BOM-marked UTF-16; anything else is refused."""
    try:
        if data.startswith(BOMS):
            return data.decode("utf-16")
        if b"\x00" in data:
            raise UnicodeDecodeError("utf-8", b"", 0, 1, "NUL byte")
        return data.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise IngestError(
            "unsupported_encoding", "Text files must be UTF-8 (or UTF-16 with a BOM).", 415
        ) from exc


class _TextBase:
    capabilities = frozenset({"text"})
    extensions: tuple[str, ...] = ()
    kind = ""
    display_name = ""

    def parse(self, data: bytes | str, meta: ImportMeta) -> list[ImportedItem]:
        if isinstance(data, bytes):
            data = decode_text(data)
        text, truncated = clean_text(data, meta.limits.max_chars)
        if not text.strip():
            raise IngestError("empty_input", "There is no text to import.")
        title = clean_label(meta.label, 200) or self._default_title(text)
        return [ImportedItem(kind="text", title=title, text=text, truncated=truncated)]

    @staticmethod
    def _default_title(text: str) -> str:
        first = next((ln.strip() for ln in text.split("\n") if ln.strip()), "")
        return clean_label(first, 80) or "Untitled"


class ManualAdapter(_TextBase):
    kind = "manual"
    display_name = "Manual entry"


class PastedTextAdapter(_TextBase):
    kind = "pasted_text"
    display_name = "Pasted text"


class TextFileAdapter(_TextBase):
    kind = "text_file"
    display_name = "Text / Markdown file"
    capabilities = frozenset({"text", "document", "binary"})
    extensions = (".txt", ".md", ".markdown")

    def parse(self, data: bytes | str, meta: ImportMeta) -> list[ImportedItem]:
        item = super().parse(data, meta)[0]
        mime = (
            "text/markdown" if meta.label.lower().endswith((".md", ".markdown")) else "text/plain"
        )
        return [
            ImportedItem(
                kind="document",
                title=item.title,
                text=item.text,
                truncated=item.truncated,
                mime=mime,
            )  # fmt: skip
        ]
