"""All tunable parameters of the voice module, in one place."""
import os
from dataclasses import dataclass
from pathlib import Path

SAMPLE_RATE = 16000
EMBEDDING_DIM = 192

# Where the pretrained model is stored. Kept outside the repository on purpose.
MODEL_DIR = Path(os.environ.get("VOICE_MODEL_DIR", Path.home() / ".cache" / "faceconnect_voice"))


@dataclass(frozen=True)
class Config:
    # --- Decision (cosine similarity) ---
    threshold: float = 0.45  # best match must reach this similarity (see REPORT.md)
    margin: float = 0.07  # and beat the runner-up (wearer included) by this much
    confidence_top: float = 0.75  # similarity mapped to confidence 1.0

    # --- Voice activity detection ---
    vad_threshold: float = 0.5  # a frame is speech above this probability

    # --- Enrollment ---
    enroll_min_speech_s: float = 8.0
    enroll_window_s: float = 3.0
    enroll_hop_s: float = 1.5
    enroll_min_windows: int = 3
    enroll_outlier_cosine: float = 0.5  # windows further than this from the median are dropped
    enroll_two_speakers_cosine: float = 0.5  # two groups of windows less similar than this = 2 people
    max_clipping_ratio: float = 0.01
    min_snr_db: float = 10.0

    # --- Live recognition ---
    first_window_s: float = 1.5  # speech needed before the first decision
    window_s: float = 2.5  # longest window given to the model
    hop_s: float = 0.5  # new decision after this much extra speech, at the start of a turn
    fast_decisions: int = 3  # after this many decisions in a turn, slow down to save CPU
    slow_hop_s: float = 1.0
    end_of_turn_s: float = 0.5  # this much silence ends a speech turn
    votes_needed: int = 2
    votes_window: int = 3
    cooldown_s: float = 60.0  # same person is not announced again before this
    max_gap_s: float = 1.0  # a longer hole between chunks resets the current turn


DEFAULT = Config()
