"""Ollie's mic: recordings become text, only for signed-in students."""

import pytest
from fastapi.testclient import TestClient

from app.core import llm
from app.main import app

client = TestClient(app)


@pytest.fixture
def headers(make_token):
    return {"Authorization": f"Bearer {make_token()}"}


@pytest.fixture
def voice(monkeypatch):
    calls: list[tuple] = []

    async def fake_transcribe(audio, filename, mime_type):
        calls.append(("transcribe", len(audio), filename, mime_type))
        return "remind me to revise heaps tomorrow"

    monkeypatch.setattr(llm, "transcribe", fake_transcribe)
    return calls


def test_a_recording_becomes_text(voice, headers) -> None:
    recording = b"\x1a\x45\xdf\xa3 webm bytes"
    files = {"audio": ("speech.webm", recording, "audio/webm;codecs=opus")}
    response = client.post("/api/voice/transcribe", files=files, headers=headers)
    assert response.status_code == 200
    assert response.json() == {"text": "remind me to revise heaps tomorrow"}
    assert voice == [("transcribe", len(recording), "speech.webm", "audio/webm")]


def test_only_audio_is_accepted(voice, headers) -> None:
    files = {"audio": ("notes.pdf", b"%PDF-1.7", "application/pdf")}
    assert client.post("/api/voice/transcribe", files=files, headers=headers).status_code == 415
    assert voice == []


def test_voice_needs_sign_in(voice) -> None:
    files = {"audio": ("speech.webm", b"webm bytes", "audio/webm")}
    assert client.post("/api/voice/transcribe", files=files).status_code == 401
    assert voice == []
