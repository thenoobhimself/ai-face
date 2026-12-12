"""Quality gates for enrollment photos.

Garbage in, garbage out: one blurry or side-on enrollment photo creates a bad
reference embedding that later causes false matches or misses. It is much
cheaper to reject a photo at upload time (and tell the person why) than to
debug wrong names during the demo.
"""
from __future__ import annotations

from dataclasses import dataclass, field

import cv2
import numpy as np

from vision_core.vision.analyzer import DetectedFace


@dataclass
class QualityReport:
    ok: bool
    reasons: list[str] = field(default_factory=list)
    metrics: dict = field(default_factory=dict)
    face: DetectedFace | None = None


def sharpness(image: np.ndarray, face: DetectedFace) -> float:
    """Variance of the Laplacian on the face crop, resized to 112x112 so the
    score does not depend on photo resolution. Low value = blurry."""
    x1, y1, x2, y2 = face.bbox.astype(int)
    h, w = image.shape[:2]
    crop = image[max(0, y1):min(h, y2), max(0, x1):min(w, x2)]
    if crop.size == 0:
        return 0.0
    gray = cv2.cvtColor(cv2.resize(crop, (112, 112)), cv2.COLOR_BGR2GRAY)
    return float(cv2.Laplacian(gray, cv2.CV_64F).var())


def yaw_offset(face: DetectedFace) -> float:
    """Cheap head-turn estimate from landmarks: where does the nose sit between
    the eyes? 0.0 = centred (frontal), ~0.5 = profile."""
    if face.kps is None:
        return 1.0
    le, re, nose = face.kps[0], face.kps[1], face.kps[2]
    eye_dist = re[0] - le[0]
    if eye_dist <= 1:
        return 1.0
    return float(abs((nose[0] - le[0]) / eye_dist - 0.5))


def assess_enrollment(image: np.ndarray, faces: list[DetectedFace], cfg) -> QualityReport:
    if len(faces) == 0:
        return QualityReport(False, ["no face found (check lighting / rotation)"])
    if len(faces) > 1:
        return QualityReport(False, [f"{len(faces)} faces found: photo must contain only you"])

    face = faces[0]
    m = {
        "face_px": round(face.min_side),
        "det_score": round(face.det_score, 3),
        "sharpness": round(sharpness(image, face), 1),
        "yaw_offset": round(yaw_offset(face), 3),
    }
    reasons = []
    if m["face_px"] < cfg.min_face_px_enroll:
        reasons.append(f"face too small ({m['face_px']}px < {cfg.min_face_px_enroll}px): come closer")
    if m["det_score"] < cfg.min_det_score_enroll:
        reasons.append("face not clearly visible")
    if m["sharpness"] < cfg.min_sharpness_enroll:
        reasons.append("photo is blurry")
    if m["yaw_offset"] > cfg.max_yaw_offset_enroll:
        reasons.append("head turned too much: look closer to the camera")
    return QualityReport(not reasons, reasons, m, face)
