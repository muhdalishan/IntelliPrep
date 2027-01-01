"""The original of an uploaded note: its owner can open it, nobody else can. Word files are read."""

import io
import zipfile

import pytest

from app.core.word import WordError, extract_docx, is_docx
from app.modules.documents import router as documents
from tests.db.test_group_files import client, students  # noqa: F401 - fixtures

W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
MC = "http://schemas.openxmlformats.org/markup-compatibility/2006"


def make_docx(body: str) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as document:
        document.writestr(
            "word/document.xml",
            f'<w:document xmlns:w="{W}" xmlns:mc="{MC}"><w:body>{body}</w:body></w:document>',
        )
    return buffer.getvalue()


def p(text: str) -> str:
    return f"<w:p><w:r><w:t>{text}</w:t></w:r></w:p>"


def test_word_text_keeps_pages_and_skips_repeated_drawings() -> None:
    data = make_docx(
        p("Deadlocks")
        + f"<mc:AlternateContent><mc:Choice>{p('Diagram')}</mc:Choice>"
        + f"<mc:Fallback>{p('Diagram')}</mc:Fallback></mc:AlternateContent>"
        + "<w:p><w:r><w:lastRenderedPageBreak/><w:t>Paging</w:t></w:r></w:p>"
    )
    assert is_docx(data)
    assert extract_docx(data) == ["Deadlocks\nDiagram", "Paging"]


def test_damaged_word_files_are_refused() -> None:
    with pytest.raises(WordError):
        extract_docx(b"PK not a zip")
    with pytest.raises(WordError):
        extract_docx(make_docx("<w:p>"))


def test_only_the_owner_opens_the_original(client, students, monkeypatch) -> None:  # noqa: F811
    async def no_indexing(*_):
        return None

    monkeypatch.setattr(documents, "process_document", no_indexing)
    alice, bob, _ = students
    subject = client.post("/api/workspace/subjects", json={"name": "OS"}, headers=alice).json()
    data = make_docx(p("Deadlocks"))
    added = client.post(
        "/api/documents",
        data={"subject_id": subject["id"]},
        files={"file": ("Week 1.docx", data, "application/octet-stream")},
        headers=alice,
    )
    assert added.status_code == 202, added.text
    url = f"/api/documents/{added.json()['id']}/file"
    opened = client.get(url, headers=alice)
    assert opened.content == data
    assert opened.headers["content-type"] == documents.DOCX_TYPE
    assert client.get(url, headers=bob).status_code == 404
    client.delete(f"/api/documents/{added.json()['id']}", headers=alice)
    assert client.get(url, headers=alice).status_code == 404
