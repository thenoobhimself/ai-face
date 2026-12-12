"""Enrollment: one recording of one person -> one embedding."""
import numpy as np

from .config import DEFAULT, SAMPLE_RATE, Config
from .embedder import embed, normalize
from .quality import EnrollmentError, check_audio, clipping_ratio, snr_db
from .vad import FRAME, speech_probabilities


def _two_speakers(embeddings: np.ndarray, config: Config) -> bool:
    """Split the windows in two groups around the least similar pair and compare the groups.

    Comparing each window to the median is not enough: when two people speak for
    about the same time, the median falls in between and looks similar to both.
    """
    similarity = embeddings @ embeddings.T
    a, b = np.unravel_index(np.argmin(similarity), similarity.shape)
    in_a = similarity[a] >= similarity[b]
    if min(in_a.sum(), (~in_a).sum()) < max(2, 0.2 * len(embeddings)):
        return False  # a few odd windows only: handled by the outlier filter
    group_a = normalize(embeddings[in_a].mean(axis=0))
    group_b = normalize(embeddings[~in_a].mean(axis=0))
    return float(group_a @ group_b) < config.enroll_two_speakers_cosine


def enroll(audio: np.ndarray, config: Config = DEFAULT) -> np.ndarray:
    """
    audio: 10-20 s of ONE person speaking, 16 kHz mono float32.
    Returns one L2-normalized float32 embedding, shape (192,).
    Raises EnrollmentError(reason) if the recording is not good enough.
    """
    try:
        audio = check_audio(audio)
    except ValueError as error:
        raise EnrollmentError("invalid_audio", str(error)) from error

    clipped = clipping_ratio(audio)
    if clipped > config.max_clipping_ratio:
        raise EnrollmentError("clipping", f"{clipped:.1%} of samples are saturated")

    probabilities = speech_probabilities(audio)
    is_speech = probabilities >= config.vad_threshold
    speech_s = is_speech.sum() * FRAME / SAMPLE_RATE
    if speech_s < config.enroll_min_speech_s:
        raise EnrollmentError(
            "too_short", f"{speech_s:.1f} s of speech, {config.enroll_min_speech_s:.0f} s needed"
        )

    snr = snr_db(audio, probabilities)
    if snr < config.min_snr_db:
        raise EnrollmentError("too_noisy", f"SNR is {snr:.0f} dB, {config.min_snr_db:.0f} dB needed")

    speech = audio[: len(probabilities) * FRAME].reshape(-1, FRAME)[is_speech].reshape(-1)
    window = int(config.enroll_window_s * SAMPLE_RATE)
    hop = int(config.enroll_hop_s * SAMPLE_RATE)
    embeddings = np.stack(
        [embed(speech[i : i + window]) for i in range(0, len(speech) - window + 1, hop)]
    )

    if _two_speakers(embeddings, config):
        raise EnrollmentError("several_speakers", "the recording must contain a single voice")

    median = normalize(np.median(embeddings, axis=0))
    kept = embeddings[embeddings @ median >= config.enroll_outlier_cosine]
    if len(kept) < config.enroll_min_windows:
        raise EnrollmentError("several_speakers", "the voice is not consistent in the recording")
    return normalize(kept.mean(axis=0))
