"""Where a reminder can go, and how it gets there.

- app: shown (and spoken by Nova) while IntelliPrep is open; delivery just makes it appear in
  the inbox the app checks.
- email: sent by the backend through Resend when it's set up, otherwise through n8n.
- telegram (and email without Resend): handed to the n8n workflow, which sends the message. The
  request body is signed with HMAC-SHA256 so nobody else can make the workflow send messages.
- sms, whatsapp: sent through Twilio to the phone number in the student's profile.
- push: a Web Push notification to every browser the student allowed, even with the app closed.

A channel is offered only when the server has the settings it needs.
"""

import hashlib
import hmac
import json
import logging
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from typing import Any, Literal

import httpx
from fastapi.concurrency import run_in_threadpool

from app.core import email as mail
from app.core.config import get_settings

log = logging.getLogger(__name__)

Channel = Literal["app", "telegram", "email", "push", "whatsapp", "sms"]
SIGNATURE_HEADER = "X-IntelliPrep-Signature"
TWILIO_API = "https://api.twilio.com/2010-04-01"


@dataclass(frozen=True)
class Delivery:
    ok: bool
    retry: bool = False
    error: str | None = None
    expired_endpoints: list[str] = field(default_factory=list)
    """Push subscriptions the browser has withdrawn; the scheduler deletes them."""


Sender = Callable[[str, bytes, dict[str, str]], Awaitable[httpx.Response]]
PushSender = Callable[[dict[str, str], str], Awaitable[int]]


def _twilio_ready() -> bool:
    settings = get_settings()
    return bool(settings.twilio_account_sid and settings.twilio_auth_token)


def available_channels() -> list[Channel]:
    """Channels this server can deliver to right now."""
    settings = get_settings()
    channels: list[Channel] = ["app"]
    if settings.n8n_webhook_url and settings.telegram_bot_username:
        channels.append("telegram")
    if settings.n8n_webhook_url or mail.email_ready():
        channels.append("email")
    if settings.vapid_public_key and settings.vapid_private_key and settings.vapid_subject:
        channels.append("push")
    if _twilio_ready() and settings.twilio_whatsapp_from:
        channels.append("whatsapp")
    if _twilio_ready() and settings.twilio_sms_from:
        channels.append("sms")
    return channels


def sign(body: bytes) -> str:
    return hmac.new(get_settings().n8n_webhook_secret.encode(), body, hashlib.sha256).hexdigest()


def verify(body: bytes, signature: str | None) -> bool:
    secret = get_settings().n8n_webhook_secret
    return bool(secret and signature) and hmac.compare_digest(sign(body), signature or "")


async def post_json(url: str, body: bytes, headers: dict[str, str]) -> httpx.Response:
    async with httpx.AsyncClient(timeout=15) as client:
        return await client.post(url, content=body, headers=headers)


async def post_twilio(to: str, sender: str, text: str) -> httpx.Response:
    settings = get_settings()
    async with httpx.AsyncClient(timeout=15) as client:
        return await client.post(
            f"{TWILIO_API}/Accounts/{settings.twilio_account_sid}/Messages.json",
            data={"To": to, "From": sender, "Body": text},
            auth=(settings.twilio_account_sid, settings.twilio_auth_token),
        )


async def web_push(subscription: dict[str, str], payload: str) -> int:
    """Sends one push message; returns the push service's status code."""
    from pywebpush import WebPushException, webpush

    settings = get_settings()

    def send() -> int:
        try:
            response = webpush(
                subscription_info={
                    "endpoint": subscription["endpoint"],
                    "keys": {"p256dh": subscription["p256dh"], "auth": subscription["auth"]},
                },
                data=payload,
                vapid_private_key=settings.vapid_private_key,
                vapid_claims={"sub": settings.vapid_subject},
                ttl=3600,
            )
        except WebPushException as exc:
            return exc.response.status_code if exc.response is not None else 503
        return response.status_code

    return await run_in_threadpool(send)


def _status_failure(code: int, service: str) -> Delivery:
    # 4xx means the request itself is wrong (won't get better by retrying); 5xx may be temporary.
    return Delivery(ok=False, retry=code >= 500 or code == 429, error=f"{service} answered {code}.")


async def _deliver_push(reminder: dict[str, Any], text: str, push: PushSender) -> Delivery:
    subscriptions = reminder.get("push_subscriptions") or []
    if not subscriptions:
        return Delivery(ok=False, error="Push isn't on in any browser. Turn it on in Settings.")
    payload = json.dumps(
        {
            "title": "IntelliPrep reminder",
            "body": text,
            "url": "/dashboard",
            "tag": str(reminder["id"]),
        }
    )
    expired: list[str] = []
    delivered = 0
    last_code = 0
    for subscription in subscriptions:
        code = await push(subscription, payload)
        last_code = code
        if 200 <= code < 300:
            delivered += 1
        elif code in (404, 410):
            expired.append(subscription["endpoint"])
    if delivered:
        return Delivery(ok=True, expired_endpoints=expired)
    if expired and len(expired) == len(subscriptions):
        return Delivery(
            ok=False,
            error="Push was turned off in every browser. Turn it on again in Settings.",
            expired_endpoints=expired,
        )
    failure = _status_failure(last_code, "The push service")
    return Delivery(ok=False, retry=failure.retry, error=failure.error, expired_endpoints=expired)


async def _deliver_twilio(channel: Channel, reminder: dict[str, Any], text: str) -> Delivery:
    phone = reminder.get("phone")
    if not phone:
        return Delivery(ok=False, error="Add your phone number in Settings first.")
    settings = get_settings()
    if channel == "whatsapp":
        to, sender = f"whatsapp:{phone}", settings.twilio_whatsapp_from
    else:
        to, sender = phone, settings.twilio_sms_from
    try:
        response = await post_twilio(to, sender, text)
    except httpx.HTTPError as exc:
        reason = f"Couldn't reach the message service ({type(exc).__name__})."
        return Delivery(ok=False, retry=True, error=reason)
    if response.is_success:
        return Delivery(ok=True)
    log.warning("Twilio refused a %s message: %s", channel, response.text[:300])
    return _status_failure(response.status_code, "The message service")


async def _deliver_email(reminder: dict[str, Any], text: str) -> Delivery:
    address = reminder.get("email")
    if not address:
        return Delivery(ok=False, error="Your account has no email address.")
    try:
        response = await mail.send_email(address, f"Reminder: {text[:80]}", f"⏰ {text}")
    except httpx.HTTPError as exc:
        reason = f"Couldn't reach the email service ({type(exc).__name__})."
        return Delivery(ok=False, retry=True, error=reason)
    if response.is_success:
        return Delivery(ok=True)
    log.warning("Resend refused an email: %s", response.text[:300])
    return _status_failure(response.status_code, "The email service")


async def deliver(
    reminder: dict[str, Any], send: Sender = post_json, push: PushSender = web_push
) -> Delivery:
    """Send one due reminder. `reminder` has the reminder row plus the owner's contact details."""
    channel: Channel = reminder["channel"]
    if channel == "app":
        return Delivery(ok=True)
    if channel not in available_channels():
        return Delivery(ok=False, error=f"{channel.capitalize()} reminders aren't available yet.")
    if channel == "telegram" and not reminder.get("telegram_chat_id"):
        return Delivery(ok=False, error="Telegram isn't connected. Connect it in Settings.")

    text = reminder["message"]
    if reminder.get("subject_name"):
        text = f"{reminder['subject_name']}: {text}"
    if channel == "push":
        return await _deliver_push(reminder, text, push)
    if channel in ("sms", "whatsapp"):
        return await _deliver_twilio(channel, reminder, f"IntelliPrep reminder: {text}")
    if channel == "email" and mail.email_ready():
        return await _deliver_email(reminder, text)

    payload = {
        "event": "reminder",
        "reminder_id": str(reminder["id"]),
        "channel": channel,
        "text": f"⏰ {text}",
        "telegram_chat_id": reminder.get("telegram_chat_id"),
        "email": reminder.get("email") if channel == "email" else None,
    }
    body = json.dumps(payload).encode()
    try:
        response = await send(
            get_settings().n8n_webhook_url,
            body,
            {"Content-Type": "application/json", SIGNATURE_HEADER: sign(body)},
        )
    except httpx.HTTPError as exc:
        reason = f"Couldn't reach the message service ({type(exc).__name__})."
        return Delivery(ok=False, retry=True, error=reason)
    if response.is_success:
        return Delivery(ok=True)
    return _status_failure(response.status_code, "Message service")
