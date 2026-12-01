"""Email through Resend: reminders and the weekly summary go out directly when it's set up."""

import asyncio
import json

import httpx
import pytest

from app.core import email as mail
from app.core.config import get_settings
from app.modules.notifications import channels


@pytest.fixture
def resend(monkeypatch):
    """A fake Resend API that records what it's asked to send."""
    settings = get_settings()
    monkeypatch.setattr(settings, "resend_api_key", "re_test")
    monkeypatch.setattr(settings, "email_from", "IntelliPrep <reminders@example.com>")
    monkeypatch.setattr(settings, "n8n_webhook_url", "")
    sent: list[dict] = []
    status = {"code": 200}

    def handle(request: httpx.Request) -> httpx.Response:
        assert request.url == httpx.URL(mail.API)
        assert request.headers["Authorization"] == "Bearer re_test"
        sent.append(json.loads(request.content))
        return httpx.Response(status["code"], json={"id": "email_1"})

    real = httpx.AsyncClient
    monkeypatch.setattr(
        mail.httpx, "AsyncClient", lambda **kw: real(transport=httpx.MockTransport(handle), **kw)
    )
    return sent, status


def reminder(**extra):
    return {
        "id": 1,
        "channel": "email",
        "message": "Revise heaps",
        "email": "ali@ucp.edu.pk",
        **extra,
    }


def test_email_is_offered_with_resend_alone(resend) -> None:
    assert "email" in channels.available_channels()
    assert "telegram" not in channels.available_channels()  # Telegram still needs n8n


def test_reminder_email_goes_through_resend(resend) -> None:
    sent, _ = resend
    result = asyncio.run(channels.deliver(reminder(subject_name="DSA")))
    assert result.ok
    [email] = sent
    assert email["to"] == ["ali@ucp.edu.pk"]
    assert email["from"] == "IntelliPrep <reminders@example.com>"
    assert email["subject"] == "Reminder: DSA: Revise heaps"
    assert "Revise heaps" in email["text"] and "<p" in email["html"]


def test_html_is_escaped(resend) -> None:
    sent, _ = resend
    asyncio.run(channels.deliver(reminder(message="<script>alert(1)</script>")))
    assert "<script>" not in sent[0]["html"] and "&lt;script&gt;" in sent[0]["html"]


def test_refusals_are_reported(resend) -> None:
    _, status = resend
    status["code"] = 429
    result = asyncio.run(channels.deliver(reminder()))
    assert not result.ok and result.retry
    assert not asyncio.run(channels.deliver(reminder(email=None))).ok


def test_without_resend_or_n8n_there_is_no_email(monkeypatch) -> None:
    settings = get_settings()
    monkeypatch.setattr(settings, "resend_api_key", "")
    monkeypatch.setattr(settings, "n8n_webhook_url", "")
    assert "email" not in channels.available_channels()
