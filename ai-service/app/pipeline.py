"""Threads: media reader -> face worker / voice worker -> WebSocket broadcast.

One process, plain threads: the models release the GIL (onnxruntime, torch), and each
worker is independent, so a slow voice model never delays the face boxes.
"""
from __future__ import annotations

import logging
import math
import queue
import threading
import time
from typing import Callable

from app.circle import CircleProvider
from app.config import Settings
from app.media import MediaReader
from app.recognizers.protocols import FaceRecognizer, VoiceRecognizer
from app.schemas import Message

log = logging.getLogger(__name__)


class Pipeline:
    def __init__(self, settings: Settings, circle: CircleProvider, publish: Callable[[Message], None],
                 face: FaceRecognizer | None, voice: VoiceRecognizer | None):
        self.s = settings
        self.circle = circle
        self.publish = publish
        self.face = face
        self.voice = voice
        self.media = MediaReader(settings, want_audio=voice is not None)
        self._stop = threading.Event()
        self._threads: list[threading.Thread] = []
        self._revision: object = object()
        self.stats = {"face_fps": 0.0, "face_ms": 0.0, "faces": 0, "audio_chunks_per_s": 0.0,
                      "voice_lag_ms": 0.0, "messages_sent": 0, "audio_level_db": None,
                      "voice_events": 0}
        self._count = {"frames": 0, "faces": 0, "chunks": 0, "energy": 0.0}
        self._last_voice_at = 0.0
        self._best_sim: float | None = None
        self._reannounce = threading.Event()
        self._circle_lock = threading.Lock()

    def request_reannounce(self) -> None:
        """A new app client connected: announce again who is in view (done in the face thread)."""
        self._reannounce.set()

    # ------------------------------------------------------------------ lifecycle
    def start(self) -> None:
        self.reload_circle()
        self.media.start()
        workers = [("circle-watch", self._circle_loop), ("stats", self._stats_loop)]
        if self.face is not None:
            workers.append(("face-worker", self._face_loop))
        if self.voice is not None:
            workers.append(("voice-worker", self._voice_loop))
        for name, target in workers:
            thread = threading.Thread(target=target, name=name, daemon=True)
            thread.start()
            self._threads.append(thread)
        log.info("Pipeline started (face=%s, voice=%s)",
                 getattr(self.face, "name", "none"), getattr(self.voice, "name", "none"))

    def stop(self) -> None:
        self._stop.set()
        self.media.stop()
        for thread in self._threads:
            thread.join(timeout=5)

    def status(self) -> dict:
        """For /ai/health: operational numbers only."""
        age = time.time() - self.media.last_frame_at if self.media.last_frame_at else None
        return {
            "media": {"state": self.media.state, "source": self.media.kind, "audio": self.media.has_audio,
                      "frame_age_ms": round(age * 1000) if age is not None else None},
            "face": {"recognizer": getattr(self.face, "name", "none"),
                     "known": getattr(self.face, "known_count", 0)},
            "circle": getattr(self.circle, "summary", lambda: {})() if hasattr(self.circle, "invalidate") else {"provider": "local"},
            "voice": {"recognizer": getattr(self.voice, "name", "none"),
                      "known": getattr(self.voice, "known_count", 0),
                      "wearer": bool(getattr(self.voice, "has_wearer", False)),
                      "events": self.stats["voice_events"],
                      "last_event_age_s": round(time.time() - self._last_voice_at, 1)
                      if self._last_voice_at else None},
            "stats": self.stats,
        }

    # ------------------------------------------------------------------ circle
    def reload_circle(self) -> None:
        with self._circle_lock:  # circle-watch thread and enrollment requests
            self._reload_circle()

    def request_circle_reload(self) -> None:
        """Right after an enrollment: fetch the circle again now (in a background thread)."""
        getattr(self.circle, "invalidate", lambda: None)()
        threading.Thread(target=self.reload_circle, name="circle-reload", daemon=True).start()

    def _reload_circle(self) -> None:
        revision = self.circle.revision()
        if revision == self._revision:
            return
        try:
            for recognizer in (self.face, self.voice):
                if recognizer is not None:
                    recognizer.update_circle(self.circle)
            self._revision = revision
            log.info("Circle loaded: %d face(s), %d voice(s)",
                     getattr(self.face, "known_count", 0), getattr(self.voice, "known_count", 0))
        except Exception:  # noqa: BLE001 (a bad file must not stop recognition)
            log.exception("Circle reload failed: keeping the previous one")

    def _circle_loop(self) -> None:
        while not self._stop.wait(self.s.circle_reload_s):
            self.reload_circle()

    # ------------------------------------------------------------------ workers
    def _face_loop(self) -> None:
        seq, interval = 0, 1.0 / max(self.s.face_fps, 0.1)
        while not self._stop.is_set():
            item = self.media.frames.wait_newer(seq, timeout=1.0)
            if item is None:
                continue
            frame, ts, seq = item
            started = time.time()
            if self._reannounce.is_set():
                self._reannounce.clear()
                getattr(self.face, "reannounce", lambda: None)()
            try:
                messages = self.face.process(frame, ts)  # type: ignore[union-attr]
            except Exception:  # noqa: BLE001 (one bad frame must never kill the worker)
                log.exception("Face processing failed")
                continue
            for message in messages:
                self.publish(message)
            self.stats["messages_sent"] += len(messages)
            self._count["frames"] += 1
            self._count["faces"] += getattr(self.face, "last_faces", 0)
            self.stats["faces"] = getattr(self.face, "last_faces", 0)
            best = getattr(self.face, "last_best", None)
            if best is not None and (self._best_sim is None or best > self._best_sim):
                self._best_sim = best
            spent = time.time() - started
            self.stats["face_ms"] = round(spent * 1000, 1)
            self.stats["face_fps"] = round(1.0 / max(spent, interval), 1)
            if interval - spent > 0:
                self._stop.wait(interval - spent)

    def _voice_loop(self) -> None:
        while not self._stop.is_set():
            try:
                chunk, ts = self.media.audio.get(timeout=1.0)
            except queue.Empty:
                continue
            try:
                events = self.voice.process(chunk, ts)  # type: ignore[union-attr]
            except Exception:  # noqa: BLE001
                log.exception("Voice processing failed")
                continue
            self._count["chunks"] += 1
            self._count["energy"] += float((chunk.astype("float64") ** 2).mean())
            self.stats["voice_lag_ms"] = round((time.time() - ts) * 1000)
            for event in events:
                self.publish(event)
                self.stats["messages_sent"] += 1
                self.stats["voice_events"] += 1
                self._last_voice_at = time.time()

    def _stats_loop(self, period: float = 5.0) -> None:
        """Every 5 s: one log line with frame rate, faces and audio rate (no identities)."""
        while not self._stop.wait(period):
            c, self._count = self._count, {"frames": 0, "faces": 0, "chunks": 0, "energy": 0.0}
            best, self._best_sim = self._best_sim, None
            self.stats["audio_chunks_per_s"] = round(c["chunks"] / period, 1)
            # Mean audio level in dBFS (-90 = silence / muted mic, speech near the mic ~ -30..-15)
            level = (round(10 * math.log10(max(c["energy"] / c["chunks"], 1e-9)), 1)
                     if c["chunks"] else None)
            self.stats["audio_level_db"] = level
            sim = ""
            if self.s.log_similarity:
                sim = f", best similarity {best:.2f} (threshold {self.s.match_threshold})" if best is not None else ", no face"
            log.info("Stats 5 s: media=%s, face %.1f fps, %.1f faces/frame, audio %.1f chunks/s (%s dBFS), "
                     "voice events %d%s",
                     self.media.state, c["frames"] / period, c["faces"] / max(c["frames"], 1),
                     c["chunks"] / period, level if level is not None else "-",
                     self.stats["voice_events"], sim)
