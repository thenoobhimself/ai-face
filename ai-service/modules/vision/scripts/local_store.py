"""JSON-file store for local development ONLY (used by enroll_folder.py and live_preview.py).

Embeddings are biometric data: never commit data/ to git (it is in
.gitignore) and use the Supabase store for anything beyond your own laptop.
"""
from __future__ import annotations

import json
import os
import threading

import numpy as np

from vision_core.recognition.gallery import Identity


class LocalJsonStore:
    def __init__(self, path: str, model_name: str):
        self.path, self.model_name = path, model_name
        self._lock = threading.Lock()

    def _read(self) -> dict:
        if not os.path.exists(self.path):
            return {"owners": {}}
        with open(self.path, encoding="utf-8") as f:
            return json.load(f)

    def _write(self, data: dict) -> None:
        os.makedirs(os.path.dirname(self.path) or ".", exist_ok=True)
        tmp = self.path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(data, f)
        os.replace(tmp, self.path)  # atomic: no half-written file on crash

    def load_identities(self, owner_user_id: str) -> list[Identity]:
        people = self._read()["owners"].get(owner_user_id, {})
        return [
            Identity(pid, p["name"], p.get("relationship", ""),
                     np.asarray(p["embeddings"], dtype=np.float32))
            for pid, p in people.items()
            if p.get("model_name") == self.model_name and p.get("consent", True)
        ]

    def save_embeddings(self, owner_user_id, person_id, embeddings, name="", relationship=""):
        with self._lock:
            data = self._read()
            people = data["owners"].setdefault(owner_user_id, {})
            people[person_id] = {
                "name": name or person_id,
                "relationship": relationship,
                "consent": True,
                "model_name": self.model_name,
                "embeddings": [np.asarray(e, dtype=float).round(6).tolist() for e in embeddings],
            }
            self._write(data)

    def delete_person(self, owner_user_id, person_id):
        with self._lock:
            data = self._read()
            data["owners"].get(owner_user_id, {}).pop(person_id, None)
            self._write(data)
