"""Where the user's circle (enrolled embeddings) comes from.

The recognizers only see the `CircleProvider` interface. Today: a local JSON file filled by
scripts/enroll_local.py. Later: a Supabase provider (service role, server side only) with
the same three methods, selected in main.py.

Embeddings are biometric data: the file is git-ignored, never logged, and only holds the
consented circle of the wearer of the camera.
"""
from __future__ import annotations

import base64
import json
import os
import threading
from pathlib import Path
from typing import Literal, Protocol

import numpy as np

Modality = Literal["face", "voice"]


def encode(vector: np.ndarray) -> str:
    return base64.b64encode(np.asarray(vector, dtype="<f4").tobytes()).decode("ascii")


def decode(text: str) -> np.ndarray:
    return np.frombuffer(base64.b64decode(text), dtype="<f4").copy()


class CircleProvider(Protocol):
    def get_known(self, modality: Modality) -> dict[str, np.ndarray]:
        """face: {person_id: (k, 512) photo embeddings}; voice: {person_id: (192,)}."""
        ...

    def get_wearer(self) -> np.ndarray | None:
        """Voice embedding of the camera wearer (never announced), or None."""
        ...

    def revision(self) -> object:
        """Changes whenever the circle changes (cheap to call: used for hot reload)."""
        ...


class LocalJsonProvider:
    """{"face_model": "...", "people": {id: {"face": [b64, ...], "voice": b64}},
    "wearer": {"voice": b64}}"""

    def __init__(self, path: Path):
        self.path = Path(path)
        self._lock = threading.Lock()

    # ---------------------------------------------------------------- reading
    def _read(self) -> dict:
        if not self.path.exists():
            return {"face_model": None, "people": {}, "wearer": {}}
        with open(self.path, encoding="utf-8") as file:
            data = json.load(file)
        data.setdefault("people", {})
        data.setdefault("wearer", {})
        return data

    def face_model(self) -> str | None:
        return self._read().get("face_model")

    def get_known(self, modality: Modality) -> dict[str, np.ndarray]:
        known = {}
        for person_id, person in self._read()["people"].items():
            if modality == "face" and person.get("face"):
                known[person_id] = np.stack([decode(e) for e in person["face"]])
            elif modality == "voice" and person.get("voice"):
                known[person_id] = decode(person["voice"])
        return known

    def get_wearer(self) -> np.ndarray | None:
        voice = self._read()["wearer"].get("voice")
        return decode(voice) if voice else None

    def revision(self) -> object:
        try:
            stat = self.path.stat()
        except FileNotFoundError:
            return None
        return (stat.st_mtime_ns, stat.st_size)

    def summary(self) -> dict:
        """Counts only (safe to print or return from /ai/health)."""
        data = self._read()
        people = data["people"].values()
        return {
            "people": len(data["people"]),
            "with_face": sum(1 for p in people if p.get("face")),
            "with_voice": sum(1 for p in people if p.get("voice")),
            "wearer_voice": bool(data["wearer"].get("voice")),
        }

    # ---------------------------------------------------------------- writing
    def _update(self, change) -> None:
        with self._lock:
            data = self._read()
            change(data)
            self.path.parent.mkdir(parents=True, exist_ok=True)
            tmp = self.path.with_suffix(".tmp")
            with open(tmp, "w", encoding="utf-8") as file:
                json.dump(data, file)
            os.replace(tmp, self.path)  # atomic: the service never reads half a file

    def save_face(self, person_id: str, embeddings: list[np.ndarray], model_name: str) -> None:
        def change(data):
            if data.get("face_model") not in (None, model_name):
                raise ValueError(
                    f"circle was enrolled with {data['face_model']}, not {model_name}: re-enroll everyone"
                )
            data["face_model"] = model_name
            data["people"].setdefault(person_id, {})["face"] = [encode(e) for e in embeddings]

        self._update(change)

    def save_voice(self, person_id: str, embedding: np.ndarray) -> None:
        self._update(lambda data: data["people"].setdefault(person_id, {}).update(voice=encode(embedding)))

    def save_wearer_voice(self, embedding: np.ndarray) -> None:
        self._update(lambda data: data["wearer"].update(voice=encode(embedding)))

    def remove(self, person_id: str) -> None:
        self._update(lambda data: data["people"].pop(person_id, None))
