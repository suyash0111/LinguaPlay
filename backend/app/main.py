from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .api.dictionary import router as dictionary_router
from .api.health import router as health_router
from .api.playback import router as playback_router
from .api.transcription import router as transcription_router
from .api.translation import router as translation_router
from .api.vocabulary import router as vocabulary_router
from .config import Settings, load_settings
from .database import Database
from .transcription import FasterWhisperProvider, TranscriptionProvider
from .transcription_jobs import TranscriptionJobs
from .translation import (
    ArgosTranslationProvider,
    TranslationProvider,
    TranslationService,
)
from .words import FreeDictProvider, GermanProcessor, WordLookup

ALLOWED_ORIGIN_REGEX = (
    r"^(chrome-extension://[a-p]{32}|"
    r"http://(localhost|127\.0\.0\.1)(:\d+)?)$"
)


def create_app(
    settings: Settings | None = None,
    translation_provider: TranslationProvider | None = None,
    transcription_provider: TranscriptionProvider | None = None,
) -> FastAPI:
    active_settings = settings or load_settings()
    active_settings.data_dir.mkdir(parents=True, exist_ok=True)
    database = Database(active_settings.database_url)

    @asynccontextmanager
    async def lifespan(active_app: FastAPI) -> AsyncIterator[None]:
        database.initialize()
        active_app.state.transcription = TranscriptionJobs(
            transcription_provider
            or FasterWhisperProvider(
                active_settings.project_root / "models" / "faster-whisper-base"
            )
        )
        try:
            yield
        finally:
            active_app.state.transcription.close()
            database.dispose()

    app = FastAPI(
        title=active_settings.app_name,
        version=active_settings.app_version,
        lifespan=lifespan,
    )
    app.state.settings = active_settings
    app.state.database = database
    provider = translation_provider or ArgosTranslationProvider(
        active_settings.project_root / "models" / "translate-de_en-1_3"
    )
    app.state.translation = TranslationService(database, provider)
    german = GermanProcessor()
    app.state.german = german
    app.state.words = WordLookup(
        german,
        FreeDictProvider(
            active_settings.project_root / "models" / "dictionary-de-en.sqlite3"
        ),
        app.state.translation,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origin_regex=ALLOWED_ORIGIN_REGEX,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type"],
    )
    app.include_router(health_router)
    app.include_router(translation_router)
    app.include_router(dictionary_router)
    app.include_router(vocabulary_router)
    app.include_router(playback_router)
    app.include_router(transcription_router)
    return app


app = create_app()
