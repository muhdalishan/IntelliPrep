"""Text from a Word document (.docx), split into pages where Word last broke them.

Like a deck, a .docx is a zip of XML parts, so this needs no extra library: the text lives in
word/document.xml, in <w:t> runs inside <w:p> paragraphs. Word records where its pages ended the
last time it saved, which lets answers cite a page; files from other programs may be one page.
"""

import io
import zipfile
from xml.etree import ElementTree

from app.core.pdf import normalize_text
from app.core.slides import SlidesError, _parse, _Reader

_W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
# A drawing is saved twice, for new and old versions of Word; the old copy repeats its text.
_FALLBACK = "{http://schemas.openxmlformats.org/markup-compatibility/2006}Fallback"
_PART = "word/document.xml"
_DAMAGED = "This Word document looks damaged or is too large to read."


class WordError(Exception):
    """The document can't be read; the message is safe to show the student."""


def is_docx(data: bytes) -> bool:
    if not data.startswith(b"PK"):
        return False
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as document:
            return _PART in document.namelist()
    except zipfile.BadZipFile:
        return False


def _walk(element: ElementTree.Element, pages: list[list[str]]) -> None:
    tag = element.tag
    if tag == _FALLBACK:
        return
    if tag == f"{_W}t":
        pages[-1].append(element.text or "")
    elif tag == f"{_W}tab":
        pages[-1].append("\t")
    elif tag == f"{_W}lastRenderedPageBreak":
        pages.append([])
    elif tag in (f"{_W}br", f"{_W}cr"):
        # A page break of the student's own is followed by Word's record of it, counted above.
        pages[-1].append("\n")
    for child in element:
        if child.tag != f"{_W}pPr":  # tab stops, not tabs
            _walk(child, pages)
    if tag == f"{_W}p":
        pages[-1].append("\n")


def extract_docx(data: bytes) -> list[str]:
    """The document's text, page by page."""
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as document:
            root = _parse(_Reader(document).read(_PART))
        pages: list[list[str]] = [[]]
        _walk(root, pages)
    except (
        zipfile.BadZipFile,
        ElementTree.ParseError,
        KeyError,
        SlidesError,
        RecursionError,
    ) as exc:
        raise WordError(_DAMAGED) from exc
    return [normalize_text("".join(page)) for page in pages]
