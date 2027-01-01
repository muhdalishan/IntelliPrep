import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager, suppress

import sentry_sdk
from fastapi import FastAPI, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import InterfaceError, OperationalError

from app.core import maintenance
from app.core.background import FinishBeforeReply
from app.core.blocks import AccountBlocked
from app.core.config import get_settings
from app.core.files import StorageError
from app.core.llm import AIUnavailable
from app.db.session import get_sessionmaker, warm_up
from app.modules.adaptive_exam.router import router as adaptive_exam_router
from app.modules.admin.router import router as admin_router
from app.modules.assistant.router import router as assistant_router
from app.modules.auth.router import router as auth_router
from app.modules.calendar.router import router as calendar_router
from app.modules.cron.router import router as cron_router
from app.modules.dashboard.router import router as dashboard_router
from app.modules.documents.router import router as documents_router
from app.modules.exam_guess.router import router as exam_guess_router
from app.modules.flashcards.router import router as flashcards_router
from app.modules.groups.live import router as group_live_router
from app.modules.groups.router import router as groups_router
from app.modules.live.router import router as live_router
from app.modules.mastery.router import router as mastery_router
from app.modules.multimodal.router import router as multimodal_router
from app.modules.notifications.router import router as notifications_router
from app.modules.notifications.scheduler import run_forever as run_reminder_scheduler
from app.modules.quizzes.router import router as quizzes_router
from app.modules.rag.router import router as rag_router
from app.modules.summaries.router import router as summaries_router
from app.modules.tutor.router import router as tutor_router
from app.modules.uploads.router import router as uploads_router
from app.modules.videos.router import router as videos_router
from app.modules.voice.router import router as voice_router
from app.modules.workspace.router import router as workspace_router

MODULE_ROUTERS = [
    auth_router,
    documents_router,
    rag_router,
    summaries_router,
    flashcards_router,
    quizzes_router,
    mastery_router,
    exam_guess_router,
    adaptive_exam_router,
    multimodal_router,
    group_live_router,
    groups_router,
    workspace_router,
    notifications_router,
    dashboard_router,
    tutor_router,
    assistant_router,
    live_router,
    voice_router,
    videos_router,
    calendar_router,
    uploads_router,
    cron_router,
    admin_router,
]


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    if settings.database_url == "local":
        # Start the local Postgres before the first request instead of during it.
        await run_in_threadpool(get_sessionmaker)
    tasks: list[asyncio.Task] = []
    if settings.database_url != "local" and not settings.vercel:
        tasks.append(asyncio.create_task(warm_up(get_sessionmaker())))
    if settings.scheduler_enabled and not settings.vercel:
        # Reminders and housekeeping run inside the API process; see
        # app/modules/notifications/scheduler.py and app/core/maintenance.py.
        tasks.append(
            asyncio.create_task(
                run_reminder_scheduler(get_sessionmaker(), settings.scheduler_interval_seconds)
            )
        )
        tasks.append(asyncio.create_task(maintenance.run_forever(get_sessionmaker())))
    yield
    for task in tasks:
        task.cancel()
        with suppress(asyncio.CancelledError):
            await task


def create_app() -> FastAPI:
    settings = get_settings()
    if settings.sentry_dsn:
        # Errors and slow requests are reported to Sentry; students' details are never sent.
        sentry_sdk.init(
            dsn=settings.sentry_dsn,
            environment=settings.environment,
            send_default_pii=False,
            traces_sample_rate=0.1,
        )
    if settings.database_url == "local" and settings.environment != "local":
        raise RuntimeError("DATABASE_URL=local is only for ENVIRONMENT=local.")
    if missing := settings.missing_for_deploy():
        raise RuntimeError(
            f"ENVIRONMENT={settings.environment} needs these settings: {', '.join(missing)}. "
            "See the deployment guide."
        )
    app = FastAPI(
        title="IntelliPrep AI API",
        version="0.1.0",
        docs_url=None if settings.is_production else "/docs",
        redoc_url=None,
        lifespan=lifespan,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        # sentry-trace and baggage link a slow page in Sentry to the slow request here.
        allow_headers=["Authorization", "Content-Type", "X-Dev-User", "sentry-trace", "baggage"],
    )

    @app.middleware("http")
    async def security_headers(request: Request, call_next):
        """Headers that stop browsers sniffing, framing or caching API responses."""
        response = await call_next(request)
        headers = response.headers
        headers.setdefault("X-Content-Type-Options", "nosniff")
        headers.setdefault("X-Frame-Options", "DENY")
        headers.setdefault("Referrer-Policy", "no-referrer")
        headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
        headers.setdefault("Cross-Origin-Opener-Policy", "same-origin")
        if not request.url.path.startswith(("/docs", "/openapi.json")):
            # The API serves only JSON; the interactive docs page needs its scripts, so it's exempt.
            headers.setdefault(
                "Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'"
            )
            headers.setdefault("Cache-Control", "no-store")
        if settings.is_production:
            headers.setdefault("Strict-Transport-Security", "max-age=63072000; includeSubDomains")
        return response

    if settings.vercel:
        app.add_middleware(FinishBeforeReply)  # added last, so it wraps everything above

    @app.exception_handler(AIUnavailable)
    async def ai_unavailable(_request: Request, exc: AIUnavailable) -> JSONResponse:
        return JSONResponse(status_code=503, content={"detail": str(exc)})

    @app.exception_handler(AccountBlocked)
    async def account_blocked(_request: Request, exc: AccountBlocked) -> JSONResponse:
        return JSONResponse(
            status_code=403,
            content={"detail": str(exc), "code": "account_blocked", "reason": exc.reason},
        )

    @app.exception_handler(StorageError)
    async def storage_unavailable(_request: Request, exc: StorageError) -> JSONResponse:
        return JSONResponse(status_code=502, content={"detail": str(exc)})

    # No reachable database yet (e.g. before the Supabase project is connected).
    @app.exception_handler(OSError)
    @app.exception_handler(OperationalError)
    @app.exception_handler(InterfaceError)
    async def database_unavailable(_request: Request, _exc: Exception) -> JSONResponse:
        return JSONResponse(
            status_code=503,
            content={"detail": "The database isn't connected yet.", "code": "database_unavailable"},
        )

    @app.get(f"{settings.api_prefix}/health", tags=["health"])
    async def health() -> dict[str, str]:
        return {"status": "ok"}

    for router in MODULE_ROUTERS:
        app.include_router(router, prefix=settings.api_prefix)

    return app


app = create_app()
