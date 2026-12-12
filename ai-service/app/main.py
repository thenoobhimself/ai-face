"""FACEConnect AI service: camera stream -> face + voice recognition -> /ai/ws events.

Run (from ai-service/):  python -m app.main     (or: uvicorn app.main:app --port 8000)
"""
from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.circle import LocalJsonProvider
from app.config import Settings, get_settings
from app.pipeline import Pipeline
from app.recognizers.registry import build_face_recognizer, build_voice_recognizer
from app.ws import Broadcaster, router


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()
    logging.basicConfig(level=settings.log_level.upper(),
                        format="%(asctime)s %(levelname)s %(name)s: %(message)s")

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        broadcaster = Broadcaster()
        broadcaster.bind(asyncio.get_running_loop())
        # Loading the models takes a few seconds: done off the event loop.
        face = await asyncio.to_thread(build_face_recognizer, settings)
        voice = await asyncio.to_thread(build_voice_recognizer, settings)
        pipeline = Pipeline(settings, LocalJsonProvider(settings.circle_path), broadcaster.publish, face, voice)
        broadcaster.on_connect = pipeline.request_reannounce
        app.state.broadcaster, app.state.pipeline, app.state.settings = broadcaster, pipeline, settings
        pipeline.start()
        try:
            yield
        finally:
            await asyncio.to_thread(pipeline.stop)

    app = FastAPI(title="FACEConnect AI service", lifespan=lifespan, docs_url=None, redoc_url=None,
                  openapi_url=None)
    app.include_router(router)
    return app


app = create_app()

if __name__ == "__main__":
    import uvicorn

    s = get_settings()
    uvicorn.run(app, host=s.host, port=s.port, log_level=s.log_level.lower())
