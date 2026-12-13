"""Slide decks and lecture recordings: read by content, slides in order, notes kept, audio heard."""

import io
import zipfile

import pytest
from fastapi.testclient import TestClient

from app.core import llm, media
from app.core.slides import SlidesError, extract_slides, is_pptx
from app.main import app

client = TestClient(app)

P = "http://schemas.openxmlformats.org/presentationml/2006/main"
A = "http://schemas.openxmlformats.org/drawingml/2006/main"
R = "http://schemas.openxmlformats.org/package/2006/relationships"
NOTES = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide"


def _xml(*paragraphs: str) -> str:
    runs = "".join(f"<a:p><a:r><a:t>{text}</a:t></a:r></a:p>" for text in paragraphs)
    return f'<p:sld xmlns:p="{P}" xmlns:a="{A}"><p:cSld><p:spTree><p:sp><p:txBody>{runs}</p:txBody></p:sp></p:spTree></p:cSld></p:sld>'


def make_pptx(slides: list[list[str]], notes: dict[int, list[str]] | None = None) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as deck:
        deck.writestr("ppt/presentation.xml", f'<p:presentation xmlns:p="{P}"/>')
        for number, lines in enumerate(slides, start=1):
            deck.writestr(f"ppt/slides/slide{number}.xml", _xml(*lines))
            if notes and number in notes:
                deck.writestr(
                    f"ppt/slides/_rels/slide{number}.xml.rels",
                    f'<Relationships xmlns="{R}"><Relationship Id="rId2" Type="{NOTES}" '
                    f'Target="../notesSlides/notesSlide{number}.xml"/></Relationships>',
                )
                deck.writestr(
                    f"ppt/notesSlides/notesSlide{number}.xml", _xml(*notes[number], str(number))
                )
    return buffer.getvalue()


def test_slides_come_out_in_order_with_their_notes() -> None:
    deck = make_pptx(
        [[f"Slide {n}"] for n in range(1, 12)],
        notes={2: ["Mention the exam question from 2023."]},
    )
    assert is_pptx(deck)
    pages = extract_slides(deck)
    assert len(pages) == 11
    assert (
        pages[1] == "Slide 2\nNotes:\nMention the exam question from 2023."
    )  # page number dropped
    assert pages[9] == "Slide 10"  # slide10 after slide9, not after slide1


def test_blank_slides_stay_empty_pages() -> None:
    assert extract_slides(make_pptx([["AVL trees"], [], ["Rotations"]])) == [
        "AVL trees",
        "",
        "Rotations",
    ]


def test_damaged_or_hostile_decks_are_refused() -> None:
    with pytest.raises(SlidesError):
        extract_slides(b"not a zip")
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as deck:
        deck.writestr("ppt/presentation.xml", "<x/>")
        deck.writestr("ppt/slides/slide1.xml", '<!DOCTYPE x [<!ENTITY a "aaaa">]><x>&a;</x>')
    with pytest.raises(SlidesError):
        extract_slides(buffer.getvalue())
    assert not is_pptx(b"PK\x03\x04 broken")


@pytest.mark.parametrize(
    ("head", "name", "expected"),
    [
        (b"ID3\x04\x00", "lecture.mp3", "audio/mpeg"),
        (b"\xff\xfb\x90\x00", "x", "audio/mpeg"),
        (b"RIFF\x00\x00\x00\x00WAVEfmt ", "a.wav", "audio/wav"),
        (b"OggS\x00", "a.ogg", "audio/ogg"),
        (b"\x1a\x45\xdf\xa3", "a.webm", "audio/webm"),
        (b"\x00\x00\x00\x20ftypM4A ", "lecture.m4a", "audio/mp4"),
        (b"\x00\x00\x00\x20ftypisom", "holiday.mov", None),  # a video, not a recording
        (b"%PDF-1.7", "notes.pdf", None),
    ],
)
def test_recordings_are_recognised_by_content(head: bytes, name: str, expected: str | None) -> None:
    assert media.audio_type(head + b"\x00" * 32, name) == expected


@pytest.fixture
def headers(make_token):
    return {"Authorization": f"Bearer {make_token()}"}


def extract(data: bytes, name: str, headers: dict):
    return client.post(
        "/api/documents/extract",
        files={"file": (name, data, "application/octet-stream")},
        headers=headers,
    )


def test_extract_reads_a_deck_slide_by_slide(headers) -> None:
    response = extract(make_pptx([["Heaps"], ["Heap sort"]]), "week5.pptx", headers)
    assert response.status_code == 200
    body = response.json()
    assert body["page_count"] == 2
    assert body["text"] == "--- Slide 1 ---\nHeaps\n\n--- Slide 2 ---\nHeap sort"


def test_extract_transcribes_a_recording(headers, monkeypatch) -> None:
    heard: list[tuple[str, str]] = []

    async def fake_transcribe(audio, mime_type):
        heard.append(mime_type)
        return "Today we cover Dijkstra's algorithm."

    monkeypatch.setattr(llm, "transcribe_lecture", fake_transcribe)
    response = extract(b"ID3\x04" + b"\x00" * 64, "lecture-7.mp3", headers)
    assert response.status_code == 200
    assert response.json()["text"] == "--- Recording 1 ---\nToday we cover Dijkstra's algorithm."
    assert heard == ["audio/mpeg"]


def test_extract_refuses_other_files(headers) -> None:
    assert extract(b"hello", "notes.png", headers).status_code == 422


def test_slides_follow_the_decks_order_not_file_names() -> None:
    buffer = io.BytesIO()
    rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
    with zipfile.ZipFile(buffer, "w") as deck:
        # The student moved slide 3 to the front.
        deck.writestr(
            "ppt/presentation.xml",
            f'<p:presentation xmlns:p="{P}" xmlns:r="{rel}"><p:sldIdLst>'
            '<p:sldId id="258" r:id="rId4"/><p:sldId id="256" r:id="rId2"/>'
            '<p:sldId id="257" r:id="rId3"/></p:sldIdLst></p:presentation>',
        )
        deck.writestr(
            "ppt/_rels/presentation.xml.rels",
            f'<Relationships xmlns="{R}">'
            + "".join(
                f'<Relationship Id="rId{n + 1}" Type="{rel}/slide" Target="slides/slide{n}.xml"/>'
                for n in (1, 2, 3)
            )
            + "</Relationships>",
        )
        for n in (1, 2, 3):
            deck.writestr(f"ppt/slides/slide{n}.xml", _xml(f"Written as slide {n}"))
    assert extract_slides(buffer.getvalue()) == [
        "Written as slide 3",
        "Written as slide 1",
        "Written as slide 2",
    ]


def test_a_part_that_unpacks_too_large_is_refused(monkeypatch) -> None:
    from app.core import slides

    monkeypatch.setattr(slides, "MAX_PART_BYTES", 50)
    with pytest.raises(SlidesError, match="too large"):
        extract_slides(make_pptx([["x" * 200]]))


def test_aac_is_not_mistaken_for_mp3() -> None:
    assert media.audio_type(b"\xff\xf1\x50\x80" + b"\x00" * 32, "memo.aac") is None
