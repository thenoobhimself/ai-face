"""Face recognizer backed by the vision team's core (vision_core), used unchanged.

vision_core's RecognitionPipeline gives, per frame, "recognition" events (announcements,
already voted and cooled down) and a "tracks" snapshot. Mapped here to the WebSocket
contract: face events for known people only, tracks for every face. Names, relationships
and "unknown person" announcements are dropped: the app maps person_id to a name.
"""
from __future__ import annotations

import logging

import numpy as np

from app.circle import CircleProvider
from app.config import Settings
from app.recognizers.protocols import readable_confidence
from app.schemas import FaceEvent, TrackItem, TracksMessage, clamp_bbox
from vision_core.config import Settings as VisionSettings
from vision_core.recognition.gallery import Gallery, Identity
from vision_core.recognition.pipeline import RecognitionPipeline
from vision_core.recognition.tracker import IoUTracker

log = logging.getLogger(__name__)


def build_analyzer(settings: Settings):
    if settings.face_analyzer == "insightface":
        from vision_core.vision.analyzer import InsightFaceAnalyzer

        return InsightFaceAnalyzer(settings.model_pack, settings.det_size, settings.det_threshold, False)
    from app.recognizers.onnx_face import OnnxFaceAnalyzer

    return OnnxFaceAnalyzer(settings.models_dir, settings.model_pack, settings.det_size, settings.det_threshold)


def vision_settings(settings: Settings) -> VisionSettings:
    """The vision core's own config object, filled from our env (FC_* vars are not used)."""
    return VisionSettings(
        _env_file=None,
        model_pack=settings.model_pack,
        det_size=settings.det_size,
        det_threshold=settings.det_threshold,
        min_face_px_live=settings.min_face_px,
        match_threshold=settings.match_threshold,
        match_margin=settings.match_margin,
        max_fps=settings.face_fps,
        track_iou=settings.track_iou,
        track_max_age_s=settings.track_max_age_s,
        vote_window=settings.vote_window,
        vote_min=settings.vote_min,
        announce_cooldown_s=settings.announce_cooldown_s,
    )


class VisionFaceRecognizer:
    name = "vision"

    def __init__(self, settings: Settings, analyzer=None):
        self.settings = settings
        self.cfg = vision_settings(settings)
        self.analyzer = analyzer or build_analyzer(settings)
        self.gallery = Gallery(self.cfg.match_threshold, self.cfg.match_margin)
        tracker = IoUTracker(self.cfg.track_iou, self.cfg.track_max_age_s, self.cfg.vote_window, self.cfg.vote_min)
        self.pipeline = RecognitionPipeline(self.analyzer, self.gallery, tracker, self.cfg)
        self.known_count = 0

    def update_circle(self, circle: CircleProvider) -> None:
        model = getattr(circle, "face_model", lambda: None)()
        if model not in (None, self.analyzer.model_name):
            log.warning("Circle faces were enrolled with another model: ignored (re-enroll)")
            self.gallery.load([])
            self.known_count = 0
            return
        # The name is never used or sent: the person_id stands in for it.
        identities = [Identity(pid, pid, "", embs) for pid, embs in circle.get_known("face").items()]
        self.gallery.load(identities)
        self.known_count = len(identities)

    def reannounce(self) -> None:
        """Forget who was announced: known people in view get a new face event."""
        for track in self.pipeline.tracker._tracks.values():
            track.announced_person = None
        self.pipeline._last_announce.clear()

    def process(self, frame: np.ndarray, ts: float) -> list[FaceEvent | TracksMessage]:
        tracks, events = self.pipeline.process_frame(frame, ts)
        # Diagnostics (aggregates only, no identity): faces detected, best similarity.
        self.last_faces = self.pipeline.stats.get("faces", 0)
        self.last_best = max((t.confidence for t in tracks if t.status != "pending"), default=None)
        out: list[FaceEvent | TracksMessage] = []
        for event in events:
            w, h = event["frame_size"]
            if event["type"] == "recognition" and event["status"] == "known":
                out.append(FaceEvent(
                    person_id=event["person_id"],
                    confidence=readable_confidence(event["confidence"], self.cfg.match_threshold,
                                                   self.settings.face_confidence_top),
                    time=ts,
                    bbox=clamp_bbox(event["bbox"], w, h),
                ))
            elif event["type"] == "tracks":
                out.append(TracksMessage(time=ts, tracks=[
                    TrackItem(
                        track_id=t["track_id"],
                        status=t["status"],
                        person_id=t["person_id"] if t["status"] == "known" else None,
                        bbox=clamp_bbox(t["bbox"], w, h),
                    )
                    for t in event["tracks"]
                ]))
        return out
