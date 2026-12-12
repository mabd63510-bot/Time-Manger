"""FastAPI application factory."""

import asyncio
import contextlib
import logging
import threading
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app import __version__
from app.ai.providers import AIProvider
from app.ai.speech import SpeechError, STTProvider
from app.api import (
    analytics,
    categories,
    checkin,
    data,
    documents,
    event_finder,
    imports,
    inbox,
    integrations,
    misc,
    notes,
    onboarding,
    reminders,
    schedule,
    suggestions,
    tasks,
    voice,
)
from app.asta.runtime import build_runtime
from app.clock import Clock, SystemClock
from app.config import Settings
from app.db.session import make_engine, run_migrations
from app.domain.errors import DomainError
from app.errors import AppError
from app.ingestion.base import IngestError
from app.security.acl import secure_data_dir
from app.security.logging import install_redaction
from app.security.middleware import AuthMiddleware, GuardMiddleware
from app.security.secrets import make_secret_store
from app.security.token import generate_token, write_token_file
from app.services.base import Ctx
from app.services.calendar import run_sweep
from app.services.feeds import start_feed_poller, startup_maintenance
from app.services.ingestion import fail_interrupted_jobs
from app.services.preferences import ensure_workspace

log = logging.getLogger("time_manger")

DOMAIN_STATUS = {"invalid_transition": 409, "invalid_recurrence": 422}


def _error(status: int, code: str, message: str, details: Any = None) -> JSONResponse:
    return JSONResponse(
        status_code=status,
        content={"error": {"code": code, "message": message, "details": details}},
    )


def create_app(
    settings: Settings | None = None,
    clock: Clock | None = None,
    *,
    ai_provider: AIProvider | None = None,
    stt_provider: STTProvider | None = None,
) -> FastAPI:
    """Build the app. ``ai_provider`` / ``stt_provider`` replace the configured ones (tests)."""
    settings = settings or Settings()
    if settings.enforce_acl:
        secure_data_dir(settings.data_dir)  # raises if other principals keep access
    else:
        settings.data_dir.mkdir(parents=True, exist_ok=True)
    engine = make_engine(settings.db_path)
    token = generate_token()
    install_redaction(token)

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        run_migrations(engine)
        with Session(engine, expire_on_commit=False) as s:
            app.state.workspace_id = ensure_workspace(s, app.state.clock)
            run_sweep(Ctx(s, app.state.workspace_id, app.state.clock))
            fail_interrupted_jobs(Ctx(s, app.state.workspace_id, app.state.clock))
        startup_maintenance(app.state)  # keychain orphans, tombstones, fingerprint upgrade
        write_token_file(settings.token_path, token)
        poller = start_feed_poller(app)
        try:
            yield
        finally:
            if poller is not None:
                poller.cancel()
                with contextlib.suppress(asyncio.CancelledError):
                    await poller
            app.state.asta.close()
            engine.dispose()

    app = FastAPI(
        title="Time Manger API", version=__version__, lifespan=lifespan,
        docs_url=None, redoc_url=None, openapi_url=None,
    )  # fmt: skip
    app.state.settings = settings
    app.state.engine = engine
    app.state.clock = clock or SystemClock()
    app.state.session_token = token
    app.state.secrets = make_secret_store(settings.secret_backend)
    # A restore / delete-all takes this lock; the feed poller skips its pass while it is held.
    app.state.maintenance_lock = threading.Lock()
    app.state.maintenance_requested = threading.Event()
    app.state.workspace_id = ""

    @app.exception_handler(AppError)
    async def _app_error(_: Request, exc: AppError) -> JSONResponse:
        return _error(exc.status_code, exc.code, exc.message, exc.details)

    @app.exception_handler(SpeechError)
    async def _speech_error(_: Request, exc: SpeechError) -> JSONResponse:
        return _error(exc.status, exc.code, exc.message)

    @app.exception_handler(IngestError)
    async def _ingest_error(_: Request, exc: IngestError) -> JSONResponse:
        return _error(exc.status_code, exc.code, exc.message, exc.details)

    @app.exception_handler(DomainError)
    async def _domain_error(_: Request, exc: DomainError) -> JSONResponse:
        return _error(DOMAIN_STATUS.get(exc.code, 422), exc.code, exc.message, exc.details)

    @app.exception_handler(RequestValidationError)
    async def _validation(_: Request, exc: RequestValidationError) -> JSONResponse:
        # Drop 'input' and 'ctx' so user content (e.g. note bodies) is never echoed back.
        details = [
            {"loc": list(e["loc"]), "msg": e["msg"], "type": e["type"]} for e in exc.errors()
        ]
        return _error(422, "validation_error", "Request validation failed.", details)

    @app.exception_handler(Exception)
    async def _unexpected(_: Request, exc: Exception) -> JSONResponse:
        log.error("Unhandled error: %s", type(exc).__name__)  # never log payloads
        return _error(500, "internal_error", "Internal server error.")

    app.state.asta = build_runtime(app, settings, provider=ai_provider, stt=stt_provider)

    prefix = "/api/v1"
    app.include_router(misc.health, prefix=prefix)
    for router in (
        tasks.router, schedule.sessions, schedule.events, schedule.calendar,
        notes.router, suggestions.router, categories.router, reminders.router,
        documents.router, imports.router, inbox.router, event_finder.router, checkin.router,
        data.router,
        misc.router,
        analytics.router, onboarding.router, integrations.router,
        app.state.asta.ai.router, voice.router,
    ):  # fmt: skip
        app.include_router(router, prefix=prefix)

    # Order matters: last added is outermost. Guard -> CORS -> Auth -> app.
    app.add_middleware(AuthMiddleware, token=token)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.origins,
        allow_methods=["GET", "POST", "PATCH", "DELETE"],
        allow_headers=["Authorization", "Content-Type", "X-Time-Manger-Client", "X-Filename"],
        allow_credentials=False,
        max_age=600,
    )
    app.add_middleware(GuardMiddleware, settings=settings)
    return app
