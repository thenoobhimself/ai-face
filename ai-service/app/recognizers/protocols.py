"""What the pipeline expects from a recognizer. Swap implementations in registry.py."""
from __future__ import annotations

from typing import Protocol

import numpy as np

from app.circle import CircleProvider
from app.schemas import FaceEvent, TracksMessage, VoiceEvent


class FaceRecognizer(Protocol):
    name: str

    def process(self, frame: np.ndarray, ts: float) -> list[FaceEvent | TracksMessage]:
        """frame: BGR uint8 (already downscaled). ts: unix seconds. Called from ONE thread."""
        ...

    def update_circle(self, circle: CircleProvider) -> None:
        """Reload the known faces (thread-safe, may be called while process() runs)."""
        ...


class VoiceRecognizer(Protocol):
    name: str

    def process(self, chunk: np.ndarray, ts: float) -> list[VoiceEvent]:
        """chunk: 16 kHz mono float32. ts: unix time of its first sample. ONE thread."""
        ...

    def update_circle(self, circle: CircleProvider) -> None: ...


def readable_confidence(similarity: float, threshold: float, top: float) -> float:
    """Same scale as the voice module: 0 -> 0.0, threshold -> 0.5, top -> 1.0.

    A readable score for the app's sensitivity filter, not a probability.
    """
    return float(np.interp(similarity, [0.0, threshold, top], [0.0, 0.5, 1.0]))
