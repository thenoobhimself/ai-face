"""Voice recognizer backed by the voice team's module (LiveRecognizer), used unchanged."""
from __future__ import annotations

import numpy as np

from app.circle import CircleProvider
from app.config import Settings
from app.schemas import VoiceEvent


class VoiceModuleRecognizer:
    name = "voice"

    def __init__(self, settings: Settings):
        from voice import LiveRecognizer

        # Loads Silero VAD + ECAPA now (several seconds), not on the first chunk.
        self._live = LiveRecognizer(
            {},
            None,
            threshold=settings.voice_threshold,
            margin=settings.voice_margin,
            cooldown_s=settings.voice_cooldown_s,
        )
        self.known_count = 0
        self.has_wearer = False

    def update_circle(self, circle: CircleProvider) -> None:
        known = circle.get_known("voice")
        wearer = circle.get_wearer()
        self._live.update_known(known, wearer)  # replaces both (wearer included)
        self.known_count = len(known)
        self.has_wearer = wearer is not None

    def process(self, chunk: np.ndarray, ts: float) -> list[VoiceEvent]:
        return [
            VoiceEvent(person_id=e["person_id"], confidence=e["confidence"], time=e["time"])
            for e in self._live.process(chunk, ts)
        ]
