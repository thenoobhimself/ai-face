"""Recognition of one speech segment against the user's circle."""
import numpy as np

from .config import DEFAULT, EMBEDDING_DIM, Config
from .embedder import embed
from .quality import check_audio

UNKNOWN = "Unknown"


def check_embedding(vector: np.ndarray) -> np.ndarray:
    vector = np.asarray(vector, dtype=np.float32)
    if vector.shape != (EMBEDDING_DIM,) or abs(float(np.linalg.norm(vector)) - 1) > 1e-2:
        raise ValueError(f"embeddings must be L2-normalized with shape ({EMBEDDING_DIM},)")
    return vector


def confidence(similarity: float, config: Config = DEFAULT) -> float:
    """Piecewise linear: 0 -> 0.0, threshold -> 0.5, confidence_top -> 1.0.

    It is a readable score, not a probability of being right.
    """
    return float(np.interp(similarity, [0.0, config.threshold, config.confidence_top], [0, 0.5, 1]))


def match(
    embedding: np.ndarray,
    known: dict[str, np.ndarray],
    wearer: np.ndarray | None = None,
    config: Config = DEFAULT,
) -> tuple[str | None, float]:
    """Returns (person_id or None, confidence). Confidence is >= 0.5 only with a name."""
    if not known:
        return None, 0.0
    ids = list(known)
    scores = np.array([float(embedding @ known[i]) for i in ids])
    best = int(np.argmax(scores))
    rivals = [float(s) for i, s in enumerate(scores) if i != best]
    if wearer is not None:
        rivals.append(float(embedding @ wearer))
    top = float(scores[best])
    accepted = top >= config.threshold and all(top - r >= config.margin for r in rivals)
    value = confidence(top, config)
    return (ids[best], value) if accepted else (None, min(value, 0.49))


def recognize(segment: np.ndarray, known: dict[str, np.ndarray], config: Config = DEFAULT) -> dict:
    """
    Stateless. segment: 1.5-4 s of speech, 16 kHz mono float32.
    known: {"person_id": embedding(192,)}, the user's circle only.
    Returns {"person_id": id | None, "name_key": id | "Unknown", "confidence": 0.0-1.0}
    """
    segment = check_audio(segment)
    known = {person: check_embedding(vector) for person, vector in known.items()}
    if not known or len(segment) < 8000 or not np.any(segment):  # under 0.5 s: no reliable voice
        return {"person_id": None, "name_key": UNKNOWN, "confidence": 0.0}
    person, value = match(embed(segment), known, config=config)
    return {"person_id": person, "name_key": person or UNKNOWN, "confidence": value}
