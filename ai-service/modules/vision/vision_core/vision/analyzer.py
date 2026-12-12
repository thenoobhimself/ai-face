"""Face detection + embedding, behind a small interface.

The rest of the code only knows `detect()` and `embed()`. To swap InsightFace
for another model later, write a new class with the same two methods and the
same `model_name` attribute: nothing else changes. (You WILL have to
re-enroll everyone: embeddings from different models are not comparable,
which is why every stored embedding is tagged with `model_name`.)
"""
from __future__ import annotations

import threading
from dataclasses import dataclass
from typing import Protocol

import numpy as np


@dataclass
class DetectedFace:
    bbox: np.ndarray  # [x1, y1, x2, y2] in pixels
    kps: np.ndarray | None  # 5 landmarks: left eye, right eye, nose, mouth L, mouth R
    det_score: float  # detector confidence 0..1 ("is this a face?", NOT "who is it?")
    embedding: np.ndarray | None = None  # (512,) L2-normalised, filled by embed()

    @property
    def width(self) -> float:
        return float(self.bbox[2] - self.bbox[0])

    @property
    def height(self) -> float:
        return float(self.bbox[3] - self.bbox[1])

    @property
    def min_side(self) -> float:
        return min(self.width, self.height)


class FaceAnalyzer(Protocol):
    model_name: str

    def detect(self, image: np.ndarray) -> list[DetectedFace]: ...

    def embed(self, image: np.ndarray, face: DetectedFace) -> np.ndarray: ...


def l2_normalize(v: np.ndarray) -> np.ndarray:
    v = np.asarray(v, dtype=np.float32)
    n = np.linalg.norm(v, axis=-1, keepdims=True)
    return v / np.maximum(n, 1e-12)


class InsightFaceAnalyzer:
    """SCRFD detector + ArcFace recognizer from the InsightFace model pack.

    Detection and embedding are split on purpose: we first detect, drop faces
    too small to recognise, and only then compute embeddings. That is faster
    than FaceAnalysis.get() (which embeds every face) and also means we
    compute fewer biometric templates of bystanders.
    """

    def __init__(self, model_pack: str = "buffalo_l", det_size: int = 640,
                 det_thresh: float = 0.5, use_gpu: bool = False):
        from insightface.app import FaceAnalysis

        providers = (["CUDAExecutionProvider", "CPUExecutionProvider"]
                     if use_gpu else ["CPUExecutionProvider"])
        app = FaceAnalysis(name=model_pack, allowed_modules=["detection", "recognition"],
                           providers=providers)
        app.prepare(ctx_id=0 if use_gpu else -1, det_thresh=det_thresh,
                    det_size=(det_size, det_size))
        self._det = app.det_model
        self._rec = app.models["recognition"]
        self._lock = threading.Lock()  # live loop and /enroll share the models
        self.model_name = f"insightface/{model_pack}"

    def detect(self, image: np.ndarray) -> list[DetectedFace]:
        with self._lock:
            bboxes, kpss = self._det.detect(image, max_num=0, metric="default")
        return [
            DetectedFace(bbox=bboxes[i, :4].astype(np.float32),
                         kps=None if kpss is None else kpss[i].astype(np.float32),
                         det_score=float(bboxes[i, 4]))
            for i in range(bboxes.shape[0])
        ]

    def embed(self, image: np.ndarray, face: DetectedFace) -> np.ndarray:
        """Align the face with its 5 landmarks to 112x112, run ArcFace, normalise."""
        from insightface.app.common import Face

        f = Face(bbox=face.bbox, kps=face.kps, det_score=face.det_score)
        with self._lock:
            emb = self._rec.get(image, f)
        face.embedding = l2_normalize(np.asarray(emb).ravel())
        return face.embedding
