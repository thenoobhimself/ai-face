"""Input validation and recording quality checks."""
import numpy as np

from .vad import FRAME


class EnrollmentError(Exception):
    """Recording refused. `reason` is a stable code the app can translate:
    invalid_audio, clipping, too_short, too_noisy, several_speakers."""

    def __init__(self, reason: str, detail: str = ""):
        self.reason = reason
        self.detail = detail
        super().__init__(f"{reason}: {detail}" if detail else reason)


def check_audio(audio: np.ndarray) -> np.ndarray:
    """Raise ValueError unless audio is finite mono float in [-1, 1]. Returns float32."""
    audio = np.asarray(audio)
    if audio.ndim != 1:
        raise ValueError(f"expected mono audio with shape (n,), got {audio.shape}")
    if not np.issubdtype(audio.dtype, np.floating):
        raise ValueError(f"expected float audio in [-1, 1], got {audio.dtype}")
    if audio.size and not np.isfinite(audio).all():
        raise ValueError("audio contains NaN or infinite values")
    # Lossy decoders (AAC) may overshoot 1.0 a little; int16-scaled data is a bug.
    if audio.size and np.abs(audio).max() > 2.0:
        raise ValueError("audio must be scaled to [-1, 1]")
    return audio.astype(np.float32, copy=False)


def clipping_ratio(audio: np.ndarray) -> float:
    return float(np.mean(np.abs(audio) >= 0.99)) if audio.size else 0.0


def snr_db(audio: np.ndarray, probabilities: np.ndarray) -> float:
    """Speech level versus background level, in dB (capped to [0, 60])."""
    frames = audio[: len(probabilities) * FRAME].reshape(-1, FRAME)
    energy = np.mean(frames.astype(np.float64) ** 2, axis=1)
    speech = energy[probabilities >= 0.5]
    background = energy[probabilities < 0.15]
    if speech.size == 0:
        return 0.0
    # Median: one breath or click must not count as background noise.
    # Not enough silence in the recording: use its quietest frames instead.
    noise = np.median(background) if background.size >= 10 else np.percentile(energy, 5)
    signal = max(speech.mean() - noise, 1e-12)
    return float(np.clip(10 * np.log10(signal / max(noise, 1e-12)), 0, 60))
