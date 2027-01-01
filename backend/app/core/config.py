import re
from functools import lru_cache
from typing import Annotated
from urllib.parse import quote

from pydantic import field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


def ready_database_url(url: str) -> str:
    """The address as Supabase shows it, made ready for the driver.

    Supabase gives `postgresql://`, and people paste the password as it is; an `@` in it would
    otherwise be read as the start of the host.
    """
    url = url.strip()
    scheme, sep, rest = url.partition("://")
    if not sep:
        return url
    if scheme in ("postgres", "postgresql"):
        scheme = "postgresql+asyncpg"
    login, at, server = rest.rpartition("@")
    if "@" in login:
        user, _, password = login.partition(":")
        login = f"{user}:{quote(password, safe='')}"
    return f"{scheme}://{login}{at}{server}"


def site_addresses(typed: str) -> list[str]:
    """The websites in CORS_ORIGINS, however they were typed.

    Takes `["https://a.com"]` as well as `https://a.com, https://b.com`. Browsers never send the
    `/` at the end, so an address saved with one would never match.
    """
    return [site.rstrip("/") for site in re.split(r"[\s,\[\]\"'“”‘’]+", typed) if site.rstrip("/")]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    environment: str = "local"
    api_prefix: str = "/api"
    cors_origins: Annotated[list[str], NoDecode] = ["http://localhost:3000"]

    @field_validator("cors_origins", mode="before")
    @classmethod
    def _cors_origins(cls, typed: str | list[str]) -> list[str]:
        return site_addresses(typed if isinstance(typed, str) else ",".join(typed))

    database_url: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/postgres"

    @field_validator("database_url")
    @classmethod
    def _database_url(cls, url: str) -> str:
        return ready_database_url(url)

    # Seals short-lived tokens the server hands out (e.g. adaptive exam answers). Set it in
    # staging and production so tokens survive restarts; empty means a random key per process.
    signing_secret: str = ""

    # Who can open the admin panel, by email, separated by commas. They can add more admins there.
    admin_emails: str = ""

    supabase_url: str = ""
    supabase_jwt_audience: str = "authenticated"
    # With the service role key, uploaded files are kept in a private Storage bucket instead of
    # the database. The key never leaves the server.
    supabase_service_role_key: str = ""
    storage_bucket: str = "intelliprep-files"

    # Abuse protection: AI requests per student per minute, and US dollars of AI per student per
    # day (resets at midnight Pakistan time). The amount set in the admin panel comes first.
    ai_requests_per_minute: int = 20
    ai_daily_budget_usd: float = 0.50
    # Scanned pages read with the vision model, per upload.
    ocr_max_pages: int = 60

    # Set by Vercel itself (VERCEL=1). There the API runs only while answering requests, so the
    # scheduler loops are off and a timer calls /api/cron/* with CRON_SECRET instead.
    vercel: bool = False
    cron_secret: str = ""

    # Reminders. The scheduler runs inside the API process and is safe to run in several
    # processes at once (rows are locked with SKIP LOCKED). Telegram and email go through an n8n
    # workflow at N8N_WEBHOOK_URL; requests are signed with N8N_WEBHOOK_SECRET.
    scheduler_enabled: bool = True
    scheduler_interval_seconds: int = 60
    n8n_webhook_url: str = ""
    # Email straight from the backend through Resend (preferred over n8n for email when set).
    # EMAIL_FROM like "IntelliPrep <reminders@yourdomain.com>"; onboarding@resend.dev to try it.
    resend_api_key: str = ""
    email_from: str = ""
    n8n_webhook_secret: str = ""
    telegram_bot_username: str = ""
    # SMS and WhatsApp through Twilio. The WhatsApp sender looks like "whatsapp:+14155238886".
    twilio_account_sid: str = ""
    twilio_auth_token: str = ""
    twilio_sms_from: str = ""
    twilio_whatsapp_from: str = ""
    # Browser push notifications (Web Push). Generate the pair once with `npx web-push
    # generate-vapid-keys`; the subject is a mailto: or https: address for push services.
    vapid_public_key: str = ""
    vapid_private_key: str = ""
    vapid_subject: str = ""

    # Video meetings in study groups run on Daily (daily.co). Without a key, meetings are off.
    daily_api_key: str = ""

    # Error tracking (sentry.io). Without a DSN nothing is sent.
    sentry_dsn: str = ""

    # AI call tracing (langfuse.com): model, speed, tokens and errors of every AI call. Off
    # without both keys. Prompts and answers are only sent with LANGFUSE_LOG_CONTENT=true.
    langfuse_public_key: str = ""
    langfuse_secret_key: str = ""
    langfuse_host: str = "https://cloud.langfuse.com"
    langfuse_log_content: bool = False

    # Short topic videos beside weak topics and summaries (YouTube Data API v3).
    youtube_api_key: str = ""

    # The API's public address (e.g. https://intelliprep-api.onrender.com/api), for links that
    # leave the app such as calendar feeds. Worked out from the request when empty.
    public_api_url: str = ""

    # AI provider for generation and embeddings: "openai" or "anthropic"
    llm_provider: str = "openai"
    openai_api_key: str = ""
    openai_model: str = "gpt-5.4-mini"
    # A quicker model for small jobs, such as ranking notes (empty: use OPENAI_MODEL).
    openai_fast_model: str = "gpt-4.1-mini"
    # Speech to text, for Ollie's mic and group voice notes.
    openai_transcribe_model: str = "gpt-4o-mini-transcribe"
    # Live calls with Ollie (Realtime API). The mini model is the cheapest; see core/pricing.py.
    openai_realtime_model: str = "gpt-realtime-2.1-mini"
    openai_realtime_voice: str = "marin"
    anthropic_api_key: str = ""
    voyage_api_key: str = ""

    @property
    def admin_email_set(self) -> set[str]:
        return {email.strip().lower() for email in self.admin_emails.split(",") if email.strip()}

    @property
    def is_production(self) -> bool:
        return self.environment == "production"

    def missing_for_deploy(self) -> list[str]:
        """Settings a staging or production server can't run safely without."""
        if self.environment == "local":
            return []
        required = {
            "SUPABASE_URL": self.supabase_url,
            "SIGNING_SECRET": self.signing_secret,
            "DATABASE_URL": "" if "localhost" in self.database_url else self.database_url,
        }
        if self.vercel:
            # Vercel refuses requests over 4.5 MB, so larger files go through Storage.
            required["SUPABASE_SERVICE_ROLE_KEY"] = self.supabase_service_role_key
        if self.llm_provider == "openai":
            required["OPENAI_API_KEY"] = self.openai_api_key
        if any("localhost" in origin for origin in self.cors_origins) and self.is_production:
            required["CORS_ORIGINS (your site's address, not localhost)"] = ""
        return [name for name, value in required.items() if not value]

    @property
    def local_dev_auth(self) -> bool:
        """Local development without a Supabase project: requests run as a fixed dev user."""
        return self.environment == "local" and not self.supabase_url


@lru_cache
def get_settings() -> Settings:
    return Settings()
