"""WebSocket broadcast (/ai/ws) and health check (/ai/health).

Worker threads call `Broadcaster.publish(message)`; delivery happens on the asyncio loop.
Each client has a small queue: a slow phone drops old messages instead of slowing
everyone down (boxes are refreshed several times a second anyway).
"""
from __future__ import annotations

import asyncio
import logging
from typing import Callable

import cv2
from fastapi import APIRouter, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import StreamingResponse

from app.schemas import Message

log = logging.getLogger(__name__)

CLIENT_QUEUE = 32


class Broadcaster:
    def __init__(self) -> None:
        self._loop: asyncio.AbstractEventLoop | None = None
        self._clients: set[asyncio.Queue[str]] = set()
        # Called on every new client: the pipeline re-announces the people already in view
        # (otherwise someone in front of the camera before the app connects is never spoken).
        self.on_connect: Callable[[], None] | None = None

    def bind(self, loop: asyncio.AbstractEventLoop) -> None:
        self._loop = loop

    @property
    def client_count(self) -> int:
        return len(self._clients)

    def publish(self, message: Message) -> None:
        """Thread-safe. The message is already a validated pydantic model."""
        if self._loop is None or not self._clients:
            return
        data = message.model_dump_json()
        self._loop.call_soon_threadsafe(self._fan_out, data)

    def _fan_out(self, data: str) -> None:
        for queue in list(self._clients):
            if queue.full():
                queue.get_nowait()  # drop the oldest message for this slow client
            queue.put_nowait(data)

    async def serve(self, websocket: WebSocket) -> None:
        queue: asyncio.Queue[str] = asyncio.Queue(maxsize=CLIENT_QUEUE)
        self._clients.add(queue)  # before accept(): no message is missed right after connecting
        await websocket.accept()
        log.info("WebSocket client connected (%d)", len(self._clients))
        if self.on_connect is not None:
            self.on_connect()
        receiver = asyncio.create_task(self._drain(websocket))
        try:
            while not receiver.done():
                getter = asyncio.create_task(queue.get())
                done, _ = await asyncio.wait({getter, receiver}, return_when=asyncio.FIRST_COMPLETED)
                if getter in done:
                    await websocket.send_text(getter.result())
                else:
                    getter.cancel()
        except (WebSocketDisconnect, RuntimeError):
            pass
        finally:
            receiver.cancel()
            self._clients.discard(queue)
            log.info("WebSocket client disconnected (%d)", len(self._clients))

    @staticmethod
    async def _drain(websocket: WebSocket) -> None:
        """The app never sends anything; reading detects the disconnect."""
        try:
            while True:
                await websocket.receive_text()
        except (WebSocketDisconnect, RuntimeError):
            return


router = APIRouter(prefix="/ai")


@router.websocket("/ws")
async def ai_ws(websocket: WebSocket) -> None:
    await websocket.app.state.broadcaster.serve(websocket)


@router.get("/health")
async def health(request: Request) -> dict:
    """Operational status only: no names, ids or scores."""
    state = request.app.state
    return {"status": "ok", "clients": state.broadcaster.client_count, **state.pipeline.status()}


LOCAL_HOSTS = {"127.0.0.1", "::1", "localhost"}


@router.get("/preview.mjpg")
async def preview(request: Request) -> StreamingResponse:
    """DEV ONLY (DEV_PREVIEW=true): MJPEG of the frames the service is processing.

    Refused unless enabled, called from this machine, and NOT forwarded by a proxy (Caddy
    adds X-Forwarded-For): in production it always answers 404. Frames are never stored.
    """
    settings = request.app.state.settings
    direct = request.client is not None and request.client.host in LOCAL_HOSTS
    if not settings.dev_preview or not direct or "x-forwarded-for" in request.headers:
        raise HTTPException(status_code=404)
    frames = request.app.state.pipeline.media.frames

    async def stream():
        seq = 0
        while not await request.is_disconnected():
            item = await asyncio.to_thread(frames.wait_newer, seq, 1.0)
            if item is None:
                continue
            frame, _, seq = item
            ok, jpeg = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, 75])
            if ok:
                yield b"--frame\r\nContent-Type: image/jpeg\r\n\r\n" + jpeg.tobytes() + b"\r\n"

    return StreamingResponse(stream(), media_type="multipart/x-mixed-replace; boundary=frame",
                             headers={"Cache-Control": "no-store"})
