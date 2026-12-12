"""Streaming recognition: VAD + sliding windows + wearer filter + voting + cooldown."""
import threading
from collections import deque
from dataclasses import replace

import numpy as np

from .config import DEFAULT, SAMPLE_RATE
from .embedder import embed, warm_up
from .quality import check_audio
from .recognize import check_embedding, match
from .vad import FRAME, VoiceActivityDetector


class LiveRecognizer:
    """Use one instance per audio stream. Any Config field can be given as a keyword."""

    def __init__(self, known: dict[str, np.ndarray], wearer: np.ndarray | None = None, **config):
        self.config = replace(DEFAULT, **config)
        self._lock = threading.Lock()
        self._vad = VoiceActivityDetector()
        self._announced: dict[str, float] = {}
        self._pending = np.empty(0, dtype=np.float32)  # samples not yet forming a frame
        self._expected_time: float | None = None
        self._start_turn()
        self.update_known(known, wearer)
        warm_up()

    def update_known(self, known: dict[str, np.ndarray], wearer: np.ndarray | None = None) -> None:
        """Replace the circle AND the wearer. A removed person is forgotten immediately."""
        known = {person: check_embedding(vector) for person, vector in known.items()}
        wearer = None if wearer is None else check_embedding(wearer)
        with self._lock:
            self._known, self._wearer = known, wearer
            self._announced = {p: t for p, t in self._announced.items() if p in known}
            self._votes.clear()

    def process(self, chunk: np.ndarray, timestamp: float) -> list[dict]:
        """
        chunk: any length of 16 kHz mono float32. timestamp: time of its FIRST sample, in seconds.
        Returns only the new confirmed events, most of the time an empty list.
        """
        chunk = check_audio(chunk)
        with self._lock:
            if (
                self._expected_time is not None
                and abs(timestamp - self._expected_time) > self.config.max_gap_s
            ):  # stream was interrupted: do not glue unrelated audio together
                self._pending = np.empty(0, dtype=np.float32)
                self._vad.reset()
                self._start_turn()
            self._expected_time = timestamp + len(chunk) / SAMPLE_RATE

            start = timestamp - len(self._pending) / SAMPLE_RATE
            audio = np.concatenate([self._pending, chunk])
            count = len(audio) // FRAME
            self._pending = audio[count * FRAME :].copy()
            events = []
            for i in range(count):
                frame = audio[i * FRAME : (i + 1) * FRAME]
                event = self._process_frame(frame, start + (i + 1) * FRAME / SAMPLE_RATE)
                if event:
                    events.append(event)
            return events

    def _start_turn(self) -> None:
        self._speech = deque(maxlen=int(self.config.window_s * SAMPLE_RATE / FRAME))
        self._speech_frames = 0
        self._silence_frames = 0
        self._decisions = 0
        self._next_decision_s = self.config.first_window_s
        self._votes: deque = deque(maxlen=self.config.votes_window)

    def _process_frame(self, frame: np.ndarray, now: float) -> dict | None:
        if self._vad.probability(frame) < self.config.vad_threshold:
            self._silence_frames += 1
            if (
                self._speech_frames
                and self._silence_frames * FRAME / SAMPLE_RATE >= self.config.end_of_turn_s
            ):
                self._start_turn()
            return None

        self._silence_frames = 0
        self._speech.append(frame.copy())
        self._speech_frames += 1
        if self._speech_frames * FRAME / SAMPLE_RATE < self._next_decision_s or not self._known:
            return None
        self._decisions += 1
        fast = self._decisions < self.config.fast_decisions
        self._next_decision_s += self.config.hop_s if fast else self.config.slow_hop_s

        person, value = match(
            embed(np.concatenate(self._speech)), self._known, self._wearer, self.config
        )
        self._votes.append((person, value))
        return self._decide(person, now)

    def _decide(self, person: str | None, now: float) -> dict | None:
        if person is None:
            return None
        values = [value for voted, value in self._votes if voted == person]
        contradicted = any(voted not in (None, person) for voted, _ in self._votes)
        if len(values) < self.config.votes_needed or contradicted:
            return None
        last = self._announced.get(person)
        if last is not None and now - last < self.config.cooldown_s:
            return None
        self._announced[person] = now
        return {
            "type": "voice",
            "person_id": person,
            "confidence": round(sum(values) / len(values), 2),
            "time": now,
        }
