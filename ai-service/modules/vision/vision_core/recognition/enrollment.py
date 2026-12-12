"""Turn a few photos of one consenting person into reference embeddings.

Used by both the /enroll API and scripts/enroll_folder.py, so there is one
single implementation of the rules.
"""
from __future__ import annotations

from dataclasses import dataclass, field

import cv2
import numpy as np

from vision_core.vision.analyzer import FaceAnalyzer, l2_normalize
from vision_core.vision.quality import assess_enrollment

MAX_SIDE = 1280  # phone photos are huge; detection does not need 12 MP


@dataclass
class EnrollmentResult:
    embeddings: list[np.ndarray] = field(default_factory=list)
    reports: list[dict] = field(default_factory=list)

    @property
    def accepted(self) -> int:
        return len(self.embeddings)


def decode_image(data: bytes) -> np.ndarray | None:
    img = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        return None
    h, w = img.shape[:2]
    scale = MAX_SIDE / max(h, w)
    if scale < 1:
        img = cv2.resize(img, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)
    return img


def enroll_images(analyzer: FaceAnalyzer, images: list[tuple[str, np.ndarray | None]], cfg) -> EnrollmentResult:
    """images: list of (label, decoded image or None if it could not be decoded)."""
    res = EnrollmentResult()
    kept: list[tuple[int, np.ndarray]] = []
    for label, img in images:
        if img is None:
            res.reports.append({"file": label, "ok": False, "reasons": ["not a readable image"]})
            continue
        q = assess_enrollment(img, analyzer.detect(img), cfg)
        report = {"file": label, "ok": q.ok, "reasons": q.reasons, "metrics": q.metrics}
        res.reports.append(report)
        if q.ok:
            kept.append((len(res.reports) - 1, analyzer.embed(img, q.face)))

    # Consistency check: all photos must show the SAME person. Each embedding
    # is compared with the average of the others; an outlier is probably a
    # photo of someone else (mistake or abuse) and is dropped.
    if len(kept) >= 3:
        embs = np.stack([e for _, e in kept])
        for i, (report_idx, emb) in enumerate(kept):
            others = l2_normalize(np.delete(embs, i, axis=0).mean(axis=0))
            sim = float(emb @ others)
            res.reports[report_idx]["metrics"]["consistency"] = round(sim, 3)
            if sim < cfg.enroll_consistency_min:
                res.reports[report_idx]["ok"] = False
                res.reports[report_idx]["reasons"].append("does not look like the same person as the other photos")
            else:
                res.embeddings.append(emb)
    else:
        res.embeddings = [e for _, e in kept]
    return res
