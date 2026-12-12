"""Reads the video stream and always keeps ONLY the newest frame.

Why this matters (the #1 real-time bug in student projects):
cv2.VideoCapture buffers frames. If the AI needs 120 ms per frame but the
camera sends a frame every 33 ms, the buffer grows and your "live" output
drifts several seconds, then minutes, behind reality. Here a background
thread reads continuously and overwrites a single slot, so the AI always
works on the most recent image and old frames are simply dropped.

Frames live only in memory and are overwritten: nothing is ever written to
disk (privacy requirement: no recording).
"""
from __future__ import annotations

import logging
import os
import threading
import time

# RTSP over TCP: avoids grey/smeared frames caused by lost UDP packets.
os.environ.setdefault("OPENCV_FFMPEG_CAPTURE_OPTIONS", "rtsp_transport;tcp")
import cv2  # noqa: E402  (must be imported after setting the env var)

log = logging.getLogger(__name__)


class LatestFrameReader:
    def __init__(self, source: str, reconnect_delay: float = 2.0):
        self.source: int | str = int(source) if source.isdigit() else source
        self.is_file = isinstance(self.source, str) and os.path.isfile(self.source)
        self.reconnect_delay = reconnect_delay
        self.connected = False
        self._lock = threading.Lock()
        self._frame = None
        self._ts = 0.0
        self._frame_id = 0
        self._running = False
        self._thread: threading.Thread | None = None

    def start(self) -> "LatestFrameReader":
        self._running = True
        self._thread = threading.Thread(target=self._run, name="frame-reader", daemon=True)
        self._thread.start()
        return self

    def stop(self) -> None:
        self._running = False
        if self._thread:
            self._thread.join(timeout=3)

    def read(self):
        """Return (frame, capture_timestamp, frame_id) or None if nothing yet."""
        with self._lock:
            if self._frame is None:
                return None
            return self._frame, self._ts, self._frame_id

    def _open(self):
        if isinstance(self.source, int):
            return cv2.VideoCapture(self.source)
        cap = cv2.VideoCapture(self.source, cv2.CAP_FFMPEG)
        cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)  # ignored by some backends; the thread is the real fix
        return cap

    def _run(self) -> None:
        while self._running:
            cap = self._open()
            if not cap.isOpened():
                self.connected = False
                log.warning("Cannot open %s, retrying in %.0fs", self.source, self.reconnect_delay)
                time.sleep(self.reconnect_delay)
                continue
            self.connected = True
            log.info("Stream opened: %s", self.source)
            # Video files are read at their native speed (otherwise they'd be
            # consumed instantly). They loop forever: handy as a demo fallback.
            delay = 1.0 / (cap.get(cv2.CAP_PROP_FPS) or 25.0) if self.is_file else 0.0
            while self._running:
                ok, frame = cap.read()
                if not ok:
                    break
                with self._lock:
                    self._frame = frame
                    self._ts = time.time()
                    self._frame_id += 1
                if delay:
                    time.sleep(delay)
            cap.release()
            self.connected = False
            if self._running and not self.is_file:
                log.warning("Stream lost, reconnecting in %.0fs", self.reconnect_delay)
                time.sleep(self.reconnect_delay)
