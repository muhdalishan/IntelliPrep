from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    environment: str = "local"
    api_prefix: str = "/api"
    cors_origins: list[str] = ["http://localhost:3000"]

    database_url: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/postgres"

    # Seals short-lived tokens the server hands out (e.g. adaptive exam answers). Set it in
    # staging and production so tokens survive restarts; empty means a random key per process.
    signing_secret: str = ""

    supabase_url: str = ""
    supabase_jwt_audience: str = "authenticated"
    # With the service role key, uploaded files are kept in a private Storage bucket instead of
    # the database. The key never leaves the server.
    supabase_service_role_key: str = ""
    storage_bucket: str = "intelliprep-files"

    # Abuse protection: AI requests per student per minute, and AI tokens per student per day
    # (resets at midnight Pakistan time).
    ai_requests_per_minute: int = 20
    ai_daily_token_budget: int = 300_000
    # Scanned pages read with the vision model, per upload.
    ocr_max_pages: int = 60

    # Reminders. The scheduler runs inside the API process and is safe to run in several
    # processes at once (rows are locked with SKIP LOCKED). Telegram and email go through an n8n
    # workflow at N8N_WEBHOOK_URL; requests are signed with N8N_WEBHOOK_SECRET.
    scheduler_enabled: bool = True
    scheduler_interval_seconds: int = 60
    n8n_webhook_url: str = ""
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

    # Video meetings in study groups connect browsers directly (WebRTC). A TURN relay lets calls
    # through strict networks (some mobile data and campus Wi-Fi); without one, public STUN only.
    # TURN_URLS is a JSON list, e.g. ["turn:global.relay.metered.ca:80"].
    turn_urls: list[str] = []
    turn_username: str = ""
    turn_credential: str = ""

    # AI provider for generation and embeddings: "openai" or "anthropic"
    llm_provider: str = "openai"
    openai_api_key: str = ""
    openai_model: str = "gpt-5-mini"
    anthropic_api_key: str = ""
    voyage_api_key: str = ""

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
