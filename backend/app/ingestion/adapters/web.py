"""Web page to readable text (URL import). Parsed with lxml in the sandbox child process.

The page is untrusted: scripts, styles, forms, embedded objects, hidden elements and comments are
dropped, nothing is executed or fetched (``no_network``, no entity expansion, no DTD loading), and
the result is plain text that goes to the AI Inbox as data.

The removal of hidden elements (``hidden``, ``aria-hidden``, inline ``display:none``) only keeps
invisible boilerplate out of the text; it is **not a prompt-injection control**. Text hidden by a
stylesheet class, off-screen positioning or tiny fonts is still extracted. Safety comes from
treating every imported character as data: nothing in it can call a tool or create a task without
the user's approval in the AI Inbox.
"""

import re

from lxml import etree, html

from app.ingestion.base import (
    ImportedItem,
    ImportMeta,
    IngestError,
    clean_label,
    clean_text,
    sha256_hex,
)

DROP = frozenset({
    "script", "style", "noscript", "template", "svg", "math", "canvas", "iframe", "frame",
    "frameset", "object", "embed", "applet", "audio", "video", "source", "track", "map", "area",
    "link", "meta", "head", "nav", "footer", "aside", "button", "select", "textarea",
    "input", "dialog",
})  # fmt: skip
BLOCK = frozenset({
    "p", "div", "section", "article", "main", "header", "li", "ul", "ol", "tr", "table", "h1",
    "h2", "h3", "h4", "h5", "h6", "blockquote", "pre", "br", "hr", "dt", "dd", "dl", "figure",
    "figcaption", "details", "summary",
})  # fmt: skip
_HIDDEN_STYLE = re.compile(r"display\s*:\s*none|visibility\s*:\s*hidden", re.IGNORECASE)
_SPACES = re.compile(r"[ \t\f\v\u00a0]+")
_BLANKS = re.compile(r"\n{3,}")
MAX_ELEMENTS = 200_000


def _is_hidden(el: html.HtmlElement) -> bool:
    if el.get("hidden") is not None or el.get("aria-hidden") == "true":
        return True
    return bool(_HIDDEN_STYLE.search(el.get("style") or ""))


def _walk(el: html.HtmlElement, out: list[str], count: list[int]) -> None:
    count[0] += 1
    if count[0] > MAX_ELEMENTS:
        raise IngestError("parse_failed", "The page is too complex to read.")
    tag = el.tag if isinstance(el.tag, str) else ""
    block = tag in BLOCK
    if block:
        out.append("\n")
    if el.text:
        out.append(el.text)
    for child in el:
        if isinstance(child.tag, str):  # skips comments and processing instructions
            _walk(child, out, count)
        if child.tail:
            out.append(child.tail)
    if block:
        out.append("\n")


class WebPageAdapter:
    kind = "url_page"
    display_name = "Web page"
    capabilities = frozenset({"text", "document", "binary"})
    extensions: tuple[str, ...] = ()  # fetched by URL, not uploaded

    def parse(self, data: bytes | str, meta: ImportMeta) -> list[ImportedItem]:
        raw = data.encode("utf-8") if isinstance(data, str) else data
        if not raw.strip():
            raise IngestError("empty_input", "The page is empty.")
        parser = html.HTMLParser(
            no_network=True, recover=True, remove_comments=True,
            remove_pis=True, huge_tree=False,
        )  # fmt: skip
        try:
            root = html.document_fromstring(raw, parser=parser)
        except (etree.ParserError, etree.XMLSyntaxError, ValueError) as exc:
            raise IngestError("parse_failed", "The page could not be read.") from exc
        title_el = root.find(".//title")
        page_title = clean_label(title_el.text_content(), 200) if title_el is not None else ""
        for el in list(root.iter()):
            if not isinstance(el.tag, str) or el.getparent() is None:
                continue
            if el.tag.lower() in DROP or _is_hidden(el):
                el.drop_tree()
        body = root.find(".//body")
        scope = body if body is not None else root
        for narrower in ("main", "article"):
            found = scope.find(f".//{narrower}")
            if found is not None and len(found.text_content().strip()) > 200:
                scope = found
                break
        parts: list[str] = []
        _walk(scope, parts, [0])
        text = "".join(parts)
        text = "\n".join(_SPACES.sub(" ", ln).strip() for ln in text.split("\n"))
        text = _BLANKS.sub("\n\n", text).strip()
        text, truncated = clean_text(text, meta.limits.max_chars)
        if not text:
            raise IngestError("empty_input", "No readable text was found on the page.")
        title = page_title or clean_label(meta.label, 200) or "Web page"
        return [
            ImportedItem(
                kind="document",
                title=title,
                text=text,
                mime="text/html",
                content_hash=sha256_hex(text),
                truncated=truncated,
            )  # fmt: skip
        ]
