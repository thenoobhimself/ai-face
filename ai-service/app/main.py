"""FACEConnect AI service: camera stream -> face + voice recognition -> /ai/ws events.

Run (from ai-service/):  python -m app.main     (or: uvicorn app.main:app --port 8000)
"""
from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI

import threading

from app.circle import LocalJsonProvider, SupabaseProvider
from app.config import Settings, get_settings
from app.enroll import EnrollmentService
from app.enroll import router as enroll_router
from app.pipeline import Pipeline
from app.recognizers.registry import build_face_recognizer, build_voice_recognizer
from app.ws import Broadcaster, router


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()
    logging.basicConfig(level=settings.log_level.upper(),
                        format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)  # one line per Supabase call otherwise

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        broadcaster = Broadcaster()
        broadcaster.bind(asyncio.get_running_loop())
        # Loading the models takes a few seconds: done off the event loop.
        face = await asyncio.to_thread(build_face_recognizer, settings)
        voice = await asyncio.to_thread(build_voice_recognizer, settings)
        circle, rpc, cipher = build_circle(settings, face)
        pipeline = Pipeline(settings, circle, broadcaster.publish, face, voice)
        broadcaster.on_connect = pipeline.request_reannounce
        app.state.broadcaster, app.state.pipeline, app.state.settings = broadcaster, pipeline, settings
        app.state.enrollment = None
        if rpc is not None:
            app.state.enrollment = EnrollmentService(settings, rpc, cipher, face_analyzer_factory(settings, face),
                                                     pipeline.request_circle_reload)
        pipeline.start()
        try:
            yield
        finally:
            await asyncio.to_thread(pipeline.stop)

    app = FastAPI(title="FACEConnect AI service", lifespan=lifespan, docs_url=None, redoc_url=None,
                  openapi_url=None)
    app.include_router(router)
    app.include_router(enroll_router)
    return app


def build_circle(settings: Settings, face):
    """CIRCLE_PROVIDER=local (data/circle.json, default) or supabase (+ /ai/enroll enabled)."""
    if settings.circle_provider == "local":
        return LocalJsonProvider(settings.circle_path), None, None
    from app.crypto import TemplateCipher, load_key
    from app.supabase_rpc import SupabaseRpc

    if not settings.owner_id:
        raise RuntimeError("CIRCLE_PROVIDER=supabase needs OWNER_ID (auth uid of the demo owner)")
    rpc = SupabaseRpc(settings.supabase_url, settings.supabase_service_role_key.get_secret_value())
    cipher = TemplateCipher(load_key(settings.embedding_key.get_secret_value()), settings.embedding_key_id)
    provider = SupabaseProvider(rpc, cipher, settings.owner_id, settings.circle_refresh_s,
                                settings.circle_stale_max_s)
    analyzer = getattr(face, "analyzer", None)
    provider.face_model_name = getattr(analyzer, "model_name", None)
    try:
        from voice.embedder import MODEL_NAME

        provider.voice_model_name = MODEL_NAME
    except ImportError:
        pass
    return provider, rpc, cipher


def face_analyzer_factory(settings: Settings, face):
    """Enrollment reuses the live recognizer's models (no second copy in RAM)."""
    analyzer = getattr(face, "analyzer", None)
    lock = threading.Lock()
    holder: list = [analyzer] if analyzer is not None else []

    def get():
        with lock:
            if not holder:
                from app.recognizers.vision_adapter import build_analyzer

                holder.append(build_analyzer(settings))
            return holder[0]

    return get


app = create_app()

if __name__ == "__main__":
    import uvicorn

    s = get_settings()
    uvicorn.run(app, host=s.host, port=s.port, log_level=s.log_level.lower())
