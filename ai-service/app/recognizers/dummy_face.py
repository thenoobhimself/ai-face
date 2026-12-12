"""OFFLINE TESTS ONLY: real face boxes (OpenCV YuNet) with FAKE identities.

Lets the app team test boxes, names and announcements without enrolled people or the
InsightFace models. Faces are sorted left to right and given DUMMY_PERSON_IDS in order;
extra faces are "unknown". Never use it with real users: the names are made up.
"""
from __future__ import annotations

from pathlib import Path

import cv2
import numpy as np

from app.circle import CircleProvider
from app.config import Settings
from app.schemas import FaceEvent, TrackItem, TracksMessage, clamp_bbox

YUNET_FILE = Path("yunet") / "face_detection_yunet_2023mar.onnx"


class DummyFaceRecognizer:
    name = "dummy"

    def __init__(self, settings: Settings, detector=None):
        self.person_ids = settings.dummy_ids
        self.cooldown_s = settings.announce_cooldown_s
        self.known_count = len(self.person_ids)
        self._last_announce: dict[str, float] = {}
        self._present: set[str] = set()
        if detector is None:
            path = settings.models_dir / YUNET_FILE
            if not path.exists():
                raise FileNotFoundError(f"{path} is missing: run python scripts/download_models.py")
            detector = cv2.FaceDetectorYN.create(str(path), "", (320, 320), 0.7)
        self._detector = detector

    def update_circle(self, circle: CircleProvider) -> None:
        """Fake identities: the circle is ignored."""

    def _detect(self, frame: np.ndarray) -> list[list[float]]:
        h, w = frame.shape[:2]
        self._detector.setInputSize((w, h))
        _, faces = self._detector.detect(frame)
        if faces is None:
            return []
        return [[float(x), float(y), float(x + fw), float(y + fh)] for x, y, fw, fh in faces[:, :4]]

    def process(self, frame: np.ndarray, ts: float) -> list[FaceEvent | TracksMessage]:
        h, w = frame.shape[:2]
        boxes = sorted(self._detect(frame), key=lambda b: b[0])
        tracks, events, present = [], [], set()
        for i, box in enumerate(boxes):
            bbox = clamp_bbox(box, w, h)
            person = self.person_ids[i] if i < len(self.person_ids) else None
            tracks.append(TrackItem(track_id=i + 1, status="known" if person else "unknown",
                                    person_id=person, bbox=bbox))
            if person is None:
                continue
            present.add(person)
            last = self._last_announce.get(person)
            if person not in self._present and (last is None or ts - last >= self.cooldown_s):
                self._last_announce[person] = ts
                events.append(FaceEvent(person_id=person, confidence=0.9, time=ts, bbox=bbox))
        self._present = present
        return [*events, TracksMessage(time=ts, tracks=tracks)]
