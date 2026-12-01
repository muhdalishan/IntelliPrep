"""Email through Resend (resend.com): reminder emails and the weekly progress summary.

With RESEND_API_KEY set, the backend sends email itself. Without it, email falls back to the n8n
workflow (if that's set up), and otherwise email isn't offered.

Resend only delivers to any address once you've verified a domain you own; until then, it sends
only to the email you signed up with, from onboarding@resend.dev (fine for trying it out).
"""

import html

import httpx

from app.core.config import get_settings

API = "https://api.resend.com/emails"


def email_ready() -> bool:
    settings = get_settings()
    return bool(settings.resend_api_key and settings.email_from)


def _html(text: str) -> str:
    """The plain text as a simple, readable HTML email."""
    paragraphs = "".join(
        f'<p style="margin:0 0 12px">{html.escape(block).replace(chr(10), "<br>")}</p>'
        for block in text.strip().split("\n\n")
    )
    return (
        '<div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;font-size:15px;'
        'line-height:1.55;color:#1f2937;max-width:560px">'
        f"{paragraphs}"
        '<p style="margin:20px 0 0;font-size:12px;color:#6b7280">IntelliPrep AI · '
        "Change what you get in Settings → Notifications.</p></div>"
    )


async def send_email(to: str, subject: str, text: str) -> httpx.Response:
    settings = get_settings()
    async with httpx.AsyncClient(timeout=15) as client:
        return await client.post(
            API,
            headers={"Authorization": f"Bearer {settings.resend_api_key}"},
            json={
                "from": settings.email_from,
                "to": [to],
                "subject": subject[:200],
                "text": text,
                "html": _html(text),
            },
        )
