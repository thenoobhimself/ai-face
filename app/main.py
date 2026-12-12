"""FACEConnect AI service: FastAPI entry point.

Run:  uvicorn app.main:app --host 0.0.0.0 --port 8000

Endpoints
  GET    /health               status, fps, latency, gallery size
  POST   /enroll               photos of ONE consenting person -> embeddings
  POST   /gallery/reload       re-read the circle (after any consent change)
  DELETE /persons/{person_id}  consent revoked: delete embeddings now
  WS     /ws/events?token=...  live recognition events
"""
from __future__ import annotations

import asyncio
import logging
import secrets
import threading
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.concurrency import run_in_threadpool

from app.config import settings
from app.events import EventHub
from app.recognition.enrollment import decode_image, enroll_images
from app.recognition.gallery import Gallery
from app.recognition.pipeline import RecognitionPipeline
from app.recognition.tracker import IoUTracker
from app.storage.base import build_store
from app.vision.analyzer import InsightFaceAnalyzer
from app.vision.frame_source import LatestFrameReader

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("faceconnect")

hub = EventHub()
S: dict = {}  # service state, filled at startup


def reload_gallery() -> int:
    S["gallery"].load(S["store"].load_identities(settings.owner_user_id))
    log.info("Gallery loaded: %d people", len(S["gallery"]))
    return len(S["gallery"])


@asynccontextmanager
async def lifespan(app: FastAPI):
    hub.bind_loop(asyncio.get_running_loop())
    analyzer = InsightFaceAnalyzer(settings.model_pack, settings.det_size,
                                   settings.det_threshold, settings.use_gpu)
    S.update(analyzer=analyzer,
             store=build_store(settings, analyzer.model_name),
             gallery=Gallery(settings.match_threshold, settings.match_margin))
    reload_gallery()
    tracker = IoUTracker(settings.track_iou, settings.track_max_age_s,
                         settings.vote_window, settings.vote_min)
    reader = LatestFrameReader(settings.stream_url).start()
    pipeline = RecognitionPipeline(analyzer, S["gallery"], tracker, settings, hub.publish_threadsafe)
    stop = threading.Event()
    worker = threading.Thread(target=pipeline.run_forever, args=(reader, stop), name="recognition", daemon=True)
    worker.start()
    S.update(reader=reader, pipeline=pipeline)
    yield
    stop.set()
    reader.stop()
    worker.join(timeout=3)


app = FastAPI(title="FACEConnect AI service", lifespan=lifespan)


def require_api_key(x_api_key: str = Header(default="")) -> None:
    if not secrets.compare_digest(x_api_key, settings.api_key):
        raise HTTPException(status_code=401, detail="invalid API key")


@app.get("/health")
def health():
    return {
        "status": "ok",
        "model": S["analyzer"].model_name,
        "stream_connected": S["reader"].connected,
        "gallery_people": len(S["gallery"]),
        "ws_clients": hub.client_count,
        **S["pipeline"].stats,
    }


@app.post("/enroll", dependencies=[Depends(require_api_key)])
async def enroll(person_id: str = Form(...), name: str = Form(""), relationship: str = Form(""),
                 owner_user_id: str = Form(default=settings.owner_user_id),
                 files: list[UploadFile] = File(...)):
    # Photos are decoded in memory and never written to disk: once this
    # request ends, only the embeddings remain.
    images = [(f.filename or f"photo{i}", decode_image(await f.read())) for i, f in enumerate(files)]
    result = await run_in_threadpool(enroll_images, S["analyzer"], images, settings)
    del images
    if result.accepted < settings.min_enroll_photos:
        raise HTTPException(status_code=422, detail={
            "message": f"need at least {settings.min_enroll_photos} good photos, got {result.accepted}",
            "photos": result.reports})
    try:
        await run_in_threadpool(S["store"].save_embeddings, owner_user_id, person_id,
                                result.embeddings, name, relationship)
    except PermissionError as e:
        raise HTTPException(status_code=403, detail=str(e))
    if owner_user_id == settings.owner_user_id:
        await run_in_threadpool(reload_gallery)
    return {"person_id": person_id, "accepted": result.accepted, "photos": result.reports}


@app.post("/gallery/reload", dependencies=[Depends(require_api_key)])
async def gallery_reload():
    return {"gallery_people": await run_in_threadpool(reload_gallery)}


@app.delete("/persons/{person_id}", dependencies=[Depends(require_api_key)])
async def delete_person(person_id: str, owner_user_id: str = settings.owner_user_id):
    await run_in_threadpool(S["store"].delete_person, owner_user_id, person_id)
    await run_in_threadpool(reload_gallery)
    return {"deleted": person_id}


@app.websocket("/ws/events")
async def ws_events(ws: WebSocket, token: str = ""):
    # MVP auth: shared secret. Production: verify a short-lived Supabase JWT.
    if not secrets.compare_digest(token, settings.api_key):
        await ws.close(code=1008)
        return
    await ws.accept()
    q = hub.subscribe()
    try:
        while True:
            await ws.send_json(await q.get())
    except WebSocketDisconnect:
        pass
    finally:
        hub.unsubscribe(q)
