"""Text from a PowerPoint deck (.pptx), one page per slide, speaker notes included.

A .pptx file is a zip of XML parts, so this needs no extra library: slide N lives in
ppt/slides/slideN.xml and its notes in ppt/notesSlides/notesSlideN.xml (linked from the slide's
relationships file). Text sits in <a:t> runs inside <a:p> paragraphs.
"""

import io
import re
import zipfile
from xml.etree import ElementTree

from app.core.pdf import normalize_text

MAX_SLIDES = 500
# Limits on unpacked XML, so a tiny "zip bomb" can't fill the memory. Enforced while reading,
# since the sizes a zip declares can lie.
MAX_PART_BYTES = 20 * 1024 * 1024
MAX_UNPACKED_BYTES = 200 * 1024 * 1024
_P = "{http://schemas.openxmlformats.org/presentationml/2006/main}"
_R = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"

_A = "{http://schemas.openxmlformats.org/drawingml/2006/main}"
_REL = "{http://schemas.openxmlformats.org/package/2006/relationships}"
_SLIDE = re.compile(r"^ppt/slides/slide(\d+)\.xml$")


class SlidesError(Exception):
    """The deck can't be read; the message is safe to show the student."""


def is_pptx(data: bytes) -> bool:
    if not data.startswith(b"PK"):
        return False
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as deck:
            return "ppt/presentation.xml" in deck.namelist()
    except zipfile.BadZipFile:
        return False


def _parse(xml: bytes) -> ElementTree.Element:
    """Office XML never declares a DTD, so any file that does is refused before parsing: that
    rules out entity tricks. (ElementTree also never fetches external entities.)"""
    if b"<!DOCTYPE" in xml or b"<!ENTITY" in xml:
        raise SlidesError("This deck looks damaged and can't be read.")
    return ElementTree.fromstring(xml)  # noqa: S314 - DTDs refused above


class _Reader:
    """Reads parts of the deck, refusing any part (or total) over the limits."""

    def __init__(self, deck: zipfile.ZipFile) -> None:
        self.deck = deck
        self.names = set(deck.namelist())
        self.total = 0

    def read(self, name: str) -> bytes:
        with self.deck.open(name) as part:
            data = part.read(MAX_PART_BYTES + 1)
        self.total += len(data)
        if len(data) > MAX_PART_BYTES or self.total > MAX_UNPACKED_BYTES:
            raise SlidesError("This deck is too large to read.")
        return data


def _paragraphs(xml: bytes) -> list[str]:
    root = _parse(xml)
    lines = []
    for paragraph in root.iter(f"{_A}p"):
        line = "".join(run.text or "" for run in paragraph.iter(f"{_A}t")).strip()
        if line:
            lines.append(line)
    return lines


def _slide_order(reader: _Reader) -> list[str]:
    """Slide parts in the order the deck shows them (presentation.xml's slide list).

    Slide files keep their names when slides are moved, so file numbers aren't the order.
    Falls back to file-number order if the list can't be read.
    """
    by_number = sorted(
        (int(match.group(1)), name) for name in reader.names if (match := _SLIDE.match(name))
    )
    fallback = [name for _, name in by_number]
    rels_name = "ppt/_rels/presentation.xml.rels"
    if "ppt/presentation.xml" not in reader.names or rels_name not in reader.names:
        return fallback
    targets = {
        rel.get("Id"): "ppt/" + rel.get("Target", "").lstrip("/").removeprefix("ppt/")
        for rel in _parse(reader.read(rels_name)).iter(f"{_REL}Relationship")
    }
    ordered = [
        targets.get(slide.get(f"{_R}id"))
        for slide in _parse(reader.read("ppt/presentation.xml")).iter(f"{_P}sldId")
    ]
    ordered = [name for name in ordered if name in reader.names]
    return ordered or fallback


def _notes_part(reader: _Reader, slide: str) -> str | None:
    folder, file = slide.rsplit("/", 1)
    rels = f"{folder}/_rels/{file}.rels"
    if rels not in reader.names:
        return None
    for rel in _parse(reader.read(rels)).iter(f"{_REL}Relationship"):
        if rel.get("Type", "").endswith("/notesSlide"):
            target = rel.get("Target", "").rsplit("/", 1)[-1]
            return f"ppt/notesSlides/{target}"
    return None


def extract_slides(data: bytes) -> list[str]:
    """Each slide's text in order; notes follow the slide text under a "Notes:" line."""
    try:
        deck = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile as exc:
        raise SlidesError("This file isn't a PowerPoint deck.") from exc
    with deck:
        reader = _Reader(deck)
        pages = []
        try:
            slides = _slide_order(reader)
            if not slides:
                raise SlidesError("This deck has no slides.")
            if len(slides) > MAX_SLIDES:
                raise SlidesError(
                    f"This deck has over {MAX_SLIDES} slides. Split it and try again."
                )
            for slide in slides:
                lines = _paragraphs(reader.read(slide))
                notes = _notes_part(reader, slide)
                if notes and notes in reader.names:
                    # Notes pages repeat the slide number as a lone digit; skip it.
                    spoken = [
                        line for line in _paragraphs(reader.read(notes)) if not line.isdigit()
                    ]
                    if spoken:
                        lines += ["Notes:", *spoken]
                pages.append(normalize_text("\n".join(lines)))
        except (ElementTree.ParseError, KeyError) as exc:
            raise SlidesError("This deck looks damaged and can't be read.") from exc
    return pages
