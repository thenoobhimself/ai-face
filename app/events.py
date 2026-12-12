"""Fan-out of events from the recognition thread to WebSocket clients.

The recognition loop runs in a normal thread; FastAPI WebSockets run in the
asyncio event loop. `publish_threadsafe` is the bridge between the two.
Each client has a bounded queue: a slow client loses old events instead of
making the whole service lag.
"""
from __future__ import annotations

import asyncio


class EventHub:
    def __init__(self, queue_size: int = 100):
        self._clients: set[asyncio.Queue] = set()
        self._loop: asyncio.AbstractEventLoop | None = None
        self._queue_size = queue_size

    def bind_loop(self, loop: asyncio.AbstractEventLoop) -> None:
        self._loop = loop

    def subscribe(self) -> asyncio.Queue:
        q: asyncio.Queue = asyncio.Queue(maxsize=self._queue_size)
        self._clients.add(q)
        return q

    def unsubscribe(self, q: asyncio.Queue) -> None:
        self._clients.discard(q)

    @property
    def client_count(self) -> int:
        return len(self._clients)

    def publish_threadsafe(self, event: dict) -> None:
        if self._loop is not None:
            self._loop.call_soon_threadsafe(self._fanout, event)

    def _fanout(self, event: dict) -> None:
        for q in list(self._clients):
            if q.full():
                try:
                    q.get_nowait()  # drop the oldest event
                except asyncio.QueueEmpty:
                    pass
            q.put_nowait(event)
