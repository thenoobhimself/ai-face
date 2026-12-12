"""InsightFace buffalo_l models (SCRFD detector + ArcFace) run with onnxruntime only.

Why: the `insightface` package needs a C++ compiler to install (no Windows wheel), but its
models are plain ONNX files. This class reproduces its pre/post-processing (SCRFD decoding,
NMS, 5-point similarity alignment to 112x112, ArcFace normalization) and implements the
vision core's `FaceAnalyzer` interface (detect + embed + model_name), so vision_core is
used unchanged. Embeddings are compatible with insightface's; still, enroll and recognize
with the same analyzer.
"""
from __future__ import annotations

import threading
from pathlib import Path

import cv2
import numpy as np
import onnxruntime as ort

from vision_core.vision.analyzer import DetectedFace, l2_normalize

PACK_FILES = {"buffalo_l": ("det_10g.onnx", "w600k_r50.onnx"), "buffalo_s": ("det_500m.onnx", "w600k_mbf.onnx")}

# Reference landmark positions of a 112x112 ArcFace crop (insightface face_align.arcface_dst)
ARCFACE_DST = np.array(
    [[38.2946, 51.6963], [73.5318, 51.5014], [56.0252, 71.7366], [41.5493, 92.3655], [70.7299, 92.2041]],
    dtype=np.float32,
)
NMS_IOU = 0.4


def _session(path: Path) -> ort.InferenceSession:
    if not path.exists():
        raise FileNotFoundError(f"{path} is missing: run python scripts/download_models.py")
    options = ort.SessionOptions()
    options.log_severity_level = 3
    return ort.InferenceSession(str(path), options, providers=["CPUExecutionProvider"])


def _nms(dets: np.ndarray, threshold: float) -> list[int]:
    x1, y1, x2, y2, scores = dets.T
    areas = (x2 - x1 + 1) * (y2 - y1 + 1)
    order = scores.argsort()[::-1]
    keep = []
    while order.size > 0:
        i = order[0]
        keep.append(int(i))
        xx1, yy1 = np.maximum(x1[i], x1[order[1:]]), np.maximum(y1[i], y1[order[1:]])
        xx2, yy2 = np.minimum(x2[i], x2[order[1:]]), np.minimum(y2[i], y2[order[1:]])
        inter = np.maximum(0.0, xx2 - xx1 + 1) * np.maximum(0.0, yy2 - yy1 + 1)
        ovr = inter / (areas[i] + areas[order[1:]] - inter)
        order = order[np.where(ovr <= threshold)[0] + 1]
    return keep


def similarity_transform(src: np.ndarray, dst: np.ndarray) -> np.ndarray:
    """Umeyama least-squares similarity (as skimage SimilarityTransform). Returns 2x3."""
    num, dim = src.shape
    src_mean, dst_mean = src.mean(axis=0), dst.mean(axis=0)
    src_d, dst_d = src - src_mean, dst - dst_mean
    a = dst_d.T @ src_d / num
    d = np.ones(dim)
    if np.linalg.det(a) < 0:
        d[-1] = -1
    u, s, vt = np.linalg.svd(a)
    rotation = u @ np.diag(d) @ vt
    scale = (s @ d) / src_d.var(axis=0).sum()
    matrix = np.zeros((2, 3), dtype=np.float64)
    matrix[:, :2] = scale * rotation
    matrix[:, 2] = dst_mean - scale * rotation @ src_mean
    return matrix


class OnnxFaceAnalyzer:
    def __init__(self, models_dir: Path, model_pack: str = "buffalo_l", det_size: int = 640,
                 det_thresh: float = 0.5):
        det_file, rec_file = PACK_FILES[model_pack]
        self._det = _session(Path(models_dir) / model_pack / det_file)
        self._rec = _session(Path(models_dir) / model_pack / rec_file)
        self._det_in = self._det.get_inputs()[0].name
        self._det_out = [o.name for o in self._det.get_outputs()]
        self._rec_in = self._rec.get_inputs()[0].name
        self._fmc = len(self._det_out) // 3  # feature map count (3 strides with landmarks)
        self._strides = [8, 16, 32, 64, 128][: self._fmc]
        self._anchors = 2
        self._size = det_size
        self._thresh = det_thresh
        self._centers: dict[tuple[int, int], np.ndarray] = {}
        self._lock = threading.Lock()
        self.model_name = f"insightface/{model_pack}"  # same tag as vision_core's InsightFaceAnalyzer

    # ----------------------------------------------------------------- detection
    def _anchor_centers(self, height: int, width: int, stride: int) -> np.ndarray:
        key = (height, stride)
        if key not in self._centers:
            centers = np.stack(np.mgrid[:height, :width][::-1], axis=-1).astype(np.float32)
            centers = (centers * stride).reshape(-1, 2)
            self._centers[key] = np.repeat(centers, self._anchors, axis=0)
        return self._centers[key]

    def detect(self, image: np.ndarray) -> list[DetectedFace]:
        h, w = image.shape[:2]
        size = self._size
        if h / w > 1.0:
            new_h, new_w = size, int(size * w / h)
        else:
            new_w, new_h = size, int(size * h / w)
        scale = new_h / h
        canvas = np.zeros((size, size, 3), dtype=np.uint8)
        canvas[:new_h, :new_w] = cv2.resize(image, (new_w, new_h))
        blob = cv2.dnn.blobFromImage(canvas, 1.0 / 128, (size, size), (127.5, 127.5, 127.5), swapRB=True)
        with self._lock:
            outs = self._det.run(self._det_out, {self._det_in: blob})

        scores_all, boxes_all, kps_all = [], [], []
        for idx, stride in enumerate(self._strides):
            scores = outs[idx].reshape(-1)
            boxes = outs[idx + self._fmc].reshape(-1, 4) * stride
            kps = outs[idx + 2 * self._fmc].reshape(-1, 10) * stride
            centers = self._anchor_centers(size // stride, size // stride, stride)
            keep = np.where(scores >= self._thresh)[0]
            if keep.size == 0:
                continue
            c = centers[keep]
            b = boxes[keep]
            scores_all.append(scores[keep])
            boxes_all.append(np.stack([c[:, 0] - b[:, 0], c[:, 1] - b[:, 1],
                                       c[:, 0] + b[:, 2], c[:, 1] + b[:, 3]], axis=-1))
            k = kps[keep].reshape(-1, 5, 2)
            kps_all.append(k + c[:, None, :])
        if not scores_all:
            return []
        scores = np.concatenate(scores_all)
        boxes = np.concatenate(boxes_all) / scale
        kps = np.concatenate(kps_all) / scale
        dets = np.hstack([boxes, scores[:, None]]).astype(np.float32)
        return [
            DetectedFace(bbox=dets[i, :4].copy(), kps=kps[i].astype(np.float32), det_score=float(dets[i, 4]))
            for i in _nms(dets, NMS_IOU)
        ]

    # ----------------------------------------------------------------- embedding
    def embed(self, image: np.ndarray, face: DetectedFace) -> np.ndarray:
        matrix = similarity_transform(face.kps.astype(np.float64), ARCFACE_DST.astype(np.float64))
        crop = cv2.warpAffine(image, matrix, (112, 112), borderValue=0.0)
        blob = cv2.dnn.blobFromImage(crop, 1.0 / 127.5, (112, 112), (127.5, 127.5, 127.5), swapRB=True)
        with self._lock:
            vector = self._rec.run(None, {self._rec_in: blob})[0]
        face.embedding = l2_normalize(np.asarray(vector).ravel())
        return face.embedding
