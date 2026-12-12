"""One PyAV connection to the camera: latest video frame + 16 kHz mono audio chunks.

- Video: every frame is decoded (the codec needs it) but only FACE_FPS frames per second
  are converted to a downscaled BGR array, and only the LATEST one is kept: no lag builds
  up when the face model is slower than the camera.
- Audio (only when a voice recognizer is on): resampled to 16 kHz mono float32, cut into
  AUDIO_CHUNK_MS chunks in a bounded queue (oldest dropped if the voice worker lags).
- The camera is often not live: the reader retries with backoff and never crashes.
- Privacy: frames and audio live in memory only, never written to disk.
"""
from __future__ import annotations

import logging
import queue
import random
import threading
import time
from pathlib import Path

import av
import numpy as np

from app.config import Settings

log = logging.getLogger(__name__)

SAMPLE_RATE = 16000
AUDIO_QUEUE = 50  # ~10 s of 200 ms chunks
AUDIO_REANCHOR_S = 3.0


class LatestFrame:
    """Single-slot mailbox: the reader overwrites, the face worker waits for a newer one."""

    def __init__(self) -> None:
        self._cond = threading.Condition()
        self._item: tuple[np.ndarray, float] | None = None
        self.seq = 0

    def put(self, frame: np.ndarray, ts: float) -> None:
        with self._cond:
            self._item, self.seq = (frame, ts), self.seq + 1
            self._cond.notify_all()

    def wait_newer(self, seq: int, timeout: float) -> tuple[np.ndarray, float, int] | None:
        with self._cond:
            if not self._cond.wait_for(lambda: self.seq > seq, timeout):
                return None
            frame, ts = self._item  # type: ignore[misc]
            return frame, ts, self.seq


def source_kind(source: str, fmt: str) -> str:
    if fmt == "opencv":
        return "webcam"
    if fmt:
        return "device"
    if "://" in source:
        return source.split("://", 1)[0]
    return "file" if Path(source).exists() else "unknown"


class MediaReader:
    def __init__(self, settings: Settings, want_audio: bool):
        self.s = settings
        self.want_audio = want_audio
        self.frames = LatestFrame()
        self.audio: queue.Queue[tuple[np.ndarray, float]] = queue.Queue(maxsize=AUDIO_QUEUE)
        self.kind = source_kind(settings.video_source, settings.video_format)
        self.state = "idle"  # idle | connecting | live | waiting | stopped
        self.has_audio = False
        self.last_frame_at = 0.0
        self._stop = threading.Event()
        self._thread = threading.Thread(target=self._run, name="media-reader", daemon=True)

    # ------------------------------------------------------------------ lifecycle
    def start(self) -> None:
        self._thread.start()
        if self.kind == "webcam" and self.want_audio and self.s.audio_source:
            self._audio_thread = threading.Thread(target=self._run_mic, name="mic-reader", daemon=True)
            self._audio_thread.start()

    def stop(self) -> None:
        self._stop.set()
        self._thread.join(timeout=5)
        self.state = "stopped"

    def _run(self) -> None:
        attempt = 0
        while not self._stop.is_set():
            self.state = "connecting"
            try:
                self._session()
                if self.kind == "file" and self.s.loop_file:
                    attempt = 0
                    continue  # demo video: start again at once
            except Exception as exc:  # noqa: BLE001 (any failure = retry later)
                # The URL may contain credentials: log the error type only.
                log.info("Media source unavailable (%s: %s)", type(exc).__name__, str(exc)[:120])
            if self._stop.is_set():
                break
            self.state = "waiting"
            delay = min(self.s.reconnect_max_s, self.s.reconnect_min_s * 2**attempt)
            attempt = min(attempt + 1, 10)
            self._stop.wait(delay * random.uniform(0.8, 1.2))

    # ------------------------------------------------------------------ one connection
    def _open(self):
        options: dict[str, str] = {}
        if self.kind == "rtsp":
            options["rtsp_transport"] = self.s.rtsp_transport
        if self.s.video_format == "dshow":
            options["rtbufsize"] = "256M"  # avoids "real-time buffer full" on slow machines
        return av.open(self.s.video_source, format=self.s.video_format or None, options=options,
                       timeout=(10.0, 5.0))

    def _session(self) -> None:
        if self.kind == "webcam":
            self._session_webcam()
            return
        container = self._open()
        try:
            video = container.streams.video[0] if container.streams.video else None
            audio = container.streams.audio[0] if self.want_audio and container.streams.audio else None
            if video is None and audio is None:
                raise RuntimeError("no usable video or audio stream")
            if video is not None:
                video.thread_type = "AUTO"
            self.has_audio = audio is not None
            resampler = av.AudioResampler(format="flt", layout="mono", rate=SAMPLE_RATE) if audio else None
            pending: list[np.ndarray] = []
            pending_len = 0
            chunk = int(SAMPLE_RATE * self.s.audio_chunk_ms / 1000)
            # Audio clock = sample count, anchored on the wall clock. RTMP over 4G delivers
            # packets in bursts: wall-clock arrival times would show fake holes > max_gap_s
            # and the voice module would reset its speech turn on every burst. Re-anchored
            # only after a real interruption (drift > AUDIO_REANCHOR_S).
            audio_clock: float | None = None
            # The face worker samples the latest frame at FACE_FPS; the dev preview needs more.
            rate = max(self.s.face_fps, self.s.preview_fps if self.s.dev_preview else 0.0)
            interval = 1.0 / max(rate, 0.1)
            last_convert = 0.0
            pace_start, pace_origin = time.monotonic(), None
            self.state = "live"
            log.info("Media source connected (%s, audio=%s)", self.kind, self.has_audio)

            for packet in container.demux(*[s for s in (video, audio) if s is not None]):
                if self._stop.is_set():
                    return
                for frame in packet.decode():
                    if isinstance(frame, av.VideoFrame):
                        if self.kind == "file" and frame.time is not None:  # play files in real time
                            pace_origin = frame.time if pace_origin is None else pace_origin
                            ahead = (frame.time - pace_origin) - (time.monotonic() - pace_start)
                            if ahead > 0:
                                self._stop.wait(ahead)
                        now = time.time()
                        if now - last_convert >= interval:
                            last_convert = now
                            self.frames.put(self._to_bgr(frame), now)
                            self.last_frame_at = now
                    elif resampler is not None:
                        for out in resampler.resample(frame):
                            samples = out.to_ndarray().reshape(-1).astype(np.float32, copy=False)
                            pending.append(samples)
                            pending_len += len(samples)
                        while pending_len >= chunk:
                            data = np.concatenate(pending)
                            piece, rest = data[:chunk], data[chunk:]
                            pending, pending_len = [rest], len(rest)
                            # time of the FIRST sample of this chunk
                            wall = time.time() - (chunk + len(rest)) / SAMPLE_RATE
                            if audio_clock is None or abs(wall - audio_clock) > AUDIO_REANCHOR_S:
                                audio_clock = wall
                            self._push_audio(piece, audio_clock)
                            audio_clock += chunk / SAMPLE_RATE
        finally:
            container.close()

    def _session_webcam(self) -> None:
        """VIDEO_FORMAT=opencv: webcam by index (the microphone runs in its own thread)."""
        import sys

        import cv2

        api = cv2.CAP_DSHOW if sys.platform == "win32" else cv2.CAP_ANY
        cap = cv2.VideoCapture(int(self.s.video_source or "0"), api)
        try:
            if not cap.isOpened():
                raise RuntimeError("webcam not available (used by another app or privacy shutter?)")
            rate = max(self.s.face_fps, self.s.preview_fps if self.s.dev_preview else 0.0)
            interval = 1.0 / max(rate, 0.1)
            last_convert, failures = 0.0, 0
            self.state = "live"
            log.info("Media source connected (webcam, audio=%s)", bool(self.s.audio_source and self.want_audio))
            while not self._stop.is_set():
                ok, frame = cap.read()  # blocks at the camera frame rate
                if not ok:
                    failures += 1
                    if failures > 30:
                        raise RuntimeError("webcam stopped sending frames")
                    continue
                failures = 0
                now = time.time()
                if now - last_convert >= interval:
                    last_convert = now
                    h, w = frame.shape[:2]
                    if w > self.s.frame_max_width:
                        nh = int(round(h * self.s.frame_max_width / w / 2)) * 2
                        frame = cv2.resize(frame, (self.s.frame_max_width, nh), interpolation=cv2.INTER_AREA)
                    self.frames.put(frame, now)
                    self.last_frame_at = now
        finally:
            cap.release()

    def _run_mic(self) -> None:
        """With VIDEO_FORMAT=opencv: microphone from AUDIO_SOURCE (PyAV), retried with backoff."""
        attempt = 0
        chunk = int(SAMPLE_RATE * self.s.audio_chunk_ms / 1000)
        while not self._stop.is_set():
            try:
                container = av.open(self.s.audio_source, format=self.s.audio_format or None,
                                    options={"audio_buffer_size": "50"}, timeout=(10.0, 5.0))
                try:
                    stream = container.streams.audio[0]
                    resampler = av.AudioResampler(format="flt", layout="mono", rate=SAMPLE_RATE)
                    self.has_audio, attempt = True, 0
                    log.info("Microphone connected")
                    buf = np.zeros(0, dtype=np.float32)
                    for frame in container.decode(stream):
                        if self._stop.is_set():
                            return
                        for out in resampler.resample(frame):
                            buf = np.concatenate([buf, out.to_ndarray().reshape(-1).astype(np.float32)])
                        while len(buf) >= chunk:
                            piece, buf = buf[:chunk], buf[chunk:]
                            self._push_audio(piece, time.time() - (chunk + len(buf)) / SAMPLE_RATE)
                finally:
                    container.close()
            except Exception as exc:  # noqa: BLE001
                log.info("Microphone unavailable (%s: %s)", type(exc).__name__, str(exc)[:120])
            self.has_audio = False
            delay = min(self.s.reconnect_max_s, self.s.reconnect_min_s * 2**attempt)
            attempt = min(attempt + 1, 10)
            self._stop.wait(delay)

    def _to_bgr(self, frame: av.VideoFrame) -> np.ndarray:
        width, height = frame.width, frame.height
        if width > self.s.frame_max_width:
            height = int(round(height * self.s.frame_max_width / width / 2)) * 2
            width = self.s.frame_max_width
        return frame.to_ndarray(width=width, height=height, format="bgr24")

    def _push_audio(self, chunk: np.ndarray, ts: float) -> None:
        if self.audio.full():
            try:
                self.audio.get_nowait()
            except queue.Empty:
                pass
        self.audio.put_nowait((chunk, ts))
