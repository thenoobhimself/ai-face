"""Speaker embedding model. Swap the model here only (e.g. ECAPA -> WeSpeaker ONNX)."""
import logging
import threading
import warnings

import numpy as np

from .config import EMBEDDING_DIM, MODEL_DIR, SAMPLE_RATE

MODEL_NAME = "speechbrain/spkrec-ecapa-voxceleb"

_model = None
_lock = threading.Lock()


def _load():
    global _model
    with _lock:
        if _model is None:
            logging.getLogger("speechbrain").setLevel(logging.WARNING)
            from speechbrain.inference.speaker import EncoderClassifier
            from speechbrain.utils.fetching import LocalStrategy

            with warnings.catch_warnings():
                warnings.simplefilter("ignore", FutureWarning)  # torch.load, inside speechbrain
                _model = EncoderClassifier.from_hparams(
                    source=MODEL_NAME,
                    savedir=str(MODEL_DIR / "ecapa"),
                    run_opts={"device": "cpu"},
                    local_strategy=LocalStrategy.COPY,  # Windows forbids symlinks by default
                )
    return _model


def warm_up() -> None:
    """Load the model now, so that the first real request is not slow."""
    embed(np.zeros(SAMPLE_RATE, dtype=np.float32) + 1e-4)


def normalize(vector: np.ndarray) -> np.ndarray:
    vector = np.asarray(vector, dtype=np.float32)
    return vector / max(float(np.linalg.norm(vector)), 1e-9)


def embed(audio: np.ndarray) -> np.ndarray:
    """16 kHz mono float32 speech -> L2-normalized float32 embedding, shape (192,)."""
    import torch

    model = _load()
    with torch.inference_mode():
        batch = torch.from_numpy(np.array(audio, dtype=np.float32)).unsqueeze(0)
        vector = model.encode_batch(batch).reshape(-1).numpy()
    if vector.shape != (EMBEDDING_DIM,):
        raise RuntimeError(f"unexpected embedding shape {vector.shape}")
    return normalize(vector)
