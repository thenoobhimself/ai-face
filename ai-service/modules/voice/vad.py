"""Silero VAD wrapper: speech probability for each 32 ms frame."""
import numpy as np

from .config import SAMPLE_RATE

FRAME = 512  # samples, imposed by Silero at 16 kHz

# Silero misses quiet voices (far from the microphone), so frames are amplified first.
# This gain is used for detection only: the speaker model receives the original audio.
TARGET_LEVEL = 0.1  # RMS, about -20 dBFS
MAX_GAIN = 10.0  # +20 dB
LEVEL_DECAY = 0.5 ** (FRAME / SAMPLE_RATE)  # the tracked level halves every second


class VoiceActivityDetector:
    """Stateful: use one instance per audio stream."""

    def __init__(self):
        from silero_vad import load_silero_vad

        self._model = load_silero_vad(onnx=True)
        self._level = 0.0

    def reset(self) -> None:
        self._model.reset_states()
        self._level = 0.0

    def _amplify(self, frame: np.ndarray) -> np.ndarray:
        """Follows loud sounds at once and quiet ones progressively. Never attenuates."""
        self._level = max(float(np.sqrt(np.mean(frame**2))), self._level * LEVEL_DECAY, 1e-6)
        return np.clip(frame * np.clip(TARGET_LEVEL / self._level, 1.0, MAX_GAIN), -1.0, 1.0)

    def probability(self, frame: np.ndarray) -> float:
        import torch

        frame = self._amplify(np.asarray(frame, dtype=np.float32)).astype(np.float32)
        return float(self._model(torch.from_numpy(frame), SAMPLE_RATE))


_offline = None


def speech_probabilities(audio: np.ndarray) -> np.ndarray:
    """One probability per complete 512-sample frame of a finished recording."""
    global _offline
    if _offline is None:
        _offline = VoiceActivityDetector()
    _offline.reset()
    count = len(audio) // FRAME
    return np.array(
        [_offline.probability(audio[i * FRAME : (i + 1) * FRAME]) for i in range(count)],
        dtype=np.float32,
    )
