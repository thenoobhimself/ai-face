"""The live loop: frame -> faces -> embeddings -> matches -> tracks -> events.

`process_frame` is a pure step you can call from a script or a test;
`run_forever` wraps it in the real-time loop used by the service.

Privacy: embeddings of faces that do not match the circle (bystanders) exist
only inside process_frame and are discarded at the end of it. They are never
stored, logged or sent anywhere.
"""
from __future__ import annotations

import logging
import threading
import time
import uuid
from typing import Callable

from vision_core.recognition.gallery import Gallery
from vision_core.recognition.tracker import IoUTracker, Track
from vision_core.vision.analyzer import FaceAnalyzer

log = logging.getLogger(__name__)


class RecognitionPipeline:
    def __init__(self, analyzer: FaceAnalyzer, gallery: Gallery, tracker: IoUTracker, cfg,
                 publish: Callable[[dict], None] = lambda e: None):
        self.analyzer, self.gallery, self.tracker, self.cfg = analyzer, gallery, tracker, cfg
        self.publish = publish
        self._last_announce: dict[str, float] = {}  # person_id -> time of last announcement
        self.stats = {"fps": 0.0, "process_ms": 0.0, "frame_age_ms": 0.0, "faces": 0}

    # ------------------------------------------------------------------ step
    def process_frame(self, frame, ts: float) -> tuple[list[Track], list[dict]]:
        h, w = frame.shape[:2]
        faces = [f for f in self.analyzer.detect(frame) if f.min_side >= self.cfg.min_face_px_live]
        detections = []
        for f in faces:
            emb = self.analyzer.embed(frame, f)
            detections.append((f.bbox, self.gallery.match(emb)))
            f.embedding = None  # drop the biometric template right away
        tracks = self.tracker.update(detections, ts)

        events = [e for t in tracks if (e := self._announcement(t, ts, w, h))]
        events.append({
            "type": "tracks",  # every processed frame: for drawing boxes in the UI
            "stream_id": self.cfg.stream_id,
            "timestamp": ts,
            "frame_size": [w, h],
            "tracks": [self._track_dict(t) for t in tracks],
        })
        self.stats["faces"] = len(faces)
        return tracks, events

    def _announcement(self, t: Track, ts: float, w: int, h: int) -> dict | None:
        """Decide whether this track deserves a spoken announcement now."""
        if t.status == "known":
            if t.announced_person == t.person_id:
                return None  # already announced for this track
            t.announced_person = t.person_id
            last = self._last_announce.get(t.person_id)
            if last is not None and ts - last < self.cfg.announce_cooldown_s:
                return None  # same person announced moments ago (e.g. they turned away and back)
            self._last_announce[t.person_id] = ts
        elif t.status == "unknown" and not t.announced_unknown and t.announced_person is None:
            t.announced_unknown = True
        else:
            return None
        return {"type": "recognition", "event_id": str(uuid.uuid4()),
                "stream_id": self.cfg.stream_id, "timestamp": ts, "frame_size": [w, h],
                **self._track_dict(t)}

    @staticmethod
    def _track_dict(t: Track) -> dict:
        return {
            "track_id": t.track_id,
            "status": t.status,
            "person_id": t.person_id,
            "name": t.name if t.status == "known" else ("Unknown person" if t.status == "unknown" else None),
            "relationship": t.relationship,
            "confidence": round(t.confidence, 3),
            "bbox": [round(float(v), 1) for v in t.bbox],
        }

    # ------------------------------------------------------------------ loop
    def run_forever(self, reader, stop: threading.Event) -> None:
        last_id, min_interval, t_prev = -1, 1.0 / self.cfg.max_fps, time.time()
        while not stop.is_set():
            item = reader.read()
            if item is None or item[2] == last_id:
                time.sleep(0.005)  # no new frame yet
                continue
            frame, ts, last_id = item
            t0 = time.time()
            try:
                _, events = self.process_frame(frame, ts)
            except Exception:  # one bad frame must never kill the service
                log.exception("Frame processing failed")
                continue
            for e in events:
                self.publish(e)
            now = time.time()
            self.stats.update(process_ms=round((now - t0) * 1000, 1),
                              frame_age_ms=round((now - ts) * 1000, 1),
                              fps=round(1.0 / max(now - t_prev, 1e-6), 1))
            t_prev = now
            if (spare := min_interval - (now - t0)) > 0:
                time.sleep(spare)
