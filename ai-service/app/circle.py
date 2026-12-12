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


class SupabaseProvider:
    """The owner's consented circle from Supabase (get_circle_templates, service role).

    - Templates are decrypted in memory (AES-GCM, app/crypto.py) and never written to disk.
    - Refreshed every CIRCLE_REFRESH_S (from the pipeline's circle-watch thread) and right
      after an enrollment (`invalidate()`), so a new guest is recognized within seconds and a
      revoked one disappears at the next refresh (get_circle_templates only returns active,
      consented members).
    - Fail closed: if Supabase cannot be reached for CIRCLE_STALE_MAX_S, the circle is
      emptied (a revocation must not be ignored because the network is down).
    - Single owner for the hackathon: OWNER_ID (auth uid of the demo account).
    """

    def __init__(self, rpc, cipher, owner_id: str, refresh_s: float = 10.0, stale_max_s: float = 120.0,
                 clock=None):
        import time as _time

        self._rpc, self._cipher, self.owner_id = rpc, cipher, owner_id
        self._refresh_s, self._stale_max_s = refresh_s, stale_max_s
        self._clock = clock or _time.monotonic
        self._lock = threading.Lock()
        self._known: dict[str, dict[str, np.ndarray]] = {"face": {}, "voice": {}}
        self._wearer: np.ndarray | None = None
        self._revision: object = None
        self._fetched_at: float | None = None  # last successful fetch
        self._tried_at: float | None = None
        self._dirty = True
        self.face_model_name: str | None = None  # set by main.py (analyzer.model_name)
        self.voice_model_name: str | None = None
        self.last_error: str | None = None

    # ------------------------------------------------------------- CircleProvider
    def get_known(self, modality: Modality) -> dict[str, np.ndarray]:
        with self._lock:
            return dict(self._known[modality])

    def get_wearer(self) -> np.ndarray | None:
        with self._lock:
            return self._wearer

    def face_model(self) -> str | None:
        return None  # filtered per row in refresh(): other models are ignored

    def revision(self) -> object:
        now = self._clock()
        due = self._tried_at is None or now - self._tried_at >= self._refresh_s
        if self._dirty or due:
            self.refresh()
        return self._revision

    def invalidate(self) -> None:
        """Next revision() fetches again (call after an enrollment)."""
        self._dirty = True

    # ------------------------------------------------------------- loading
    def _decrypt_rows(self, modality: str, rows: list[dict], expected_model: str | None):
        from app.crypto import TemplateCryptoError, associated_data, from_bytea

        known: dict[str, np.ndarray] = {}
        wearer = None
        skipped = 0
        for row in rows:
            if expected_model and row.get("model") != expected_model:
                skipped += 1
                continue
            member_id = row.get("member_id")
            aad = associated_data(self.owner_id, member_id, modality, row["model"], int(row["dim"]))
            try:
                vectors = self._cipher.decrypt(from_bytea(row["embedding_enc"]), aad, int(row["dim"]))
            except TemplateCryptoError:
                skipped += 1  # wrong key / tampered / foreign row: never used
                continue
            if row.get("is_wearer"):
                wearer = vectors[0]
            elif member_id:
                known[member_id] = vectors if modality == "face" else vectors[0]
        return known, wearer, skipped

    def refresh(self) -> bool:
        import hashlib
        import logging

        log = logging.getLogger(__name__)
        self._tried_at = self._clock()
        self._dirty = False
        try:
            face_rows = self._rpc.call("get_circle_templates", {"owner_id": self.owner_id, "modality": "face"})
            voice_rows = self._rpc.call("get_circle_templates", {"owner_id": self.owner_id, "modality": "voice"})
        except Exception as error:  # noqa: BLE001 (network / Supabase down)
            code = getattr(error, "code", type(error).__name__)
            if code != self.last_error:
                log.warning("Circle refresh from Supabase failed (%s): keeping the previous circle", code)
            self.last_error = code
            stale = self._fetched_at is None or self._tried_at - self._fetched_at >= self._stale_max_s
            if stale and (self._known["face"] or self._known["voice"] or self._wearer is not None):
                log.warning("Supabase unreachable for too long: circle cleared (fail closed)")
                with self._lock:
                    self._known, self._wearer = {"face": {}, "voice": {}}, None
                self._revision = ("cleared", self._tried_at)
            return False
        self.last_error = None
        face, _, skipped_f = self._decrypt_rows("face", face_rows or [], self.face_model_name)
        voice, wearer, skipped_v = self._decrypt_rows("voice", voice_rows or [], self.voice_model_name)
        if skipped_f or skipped_v:
            log.warning("Circle: %d template(s) skipped (other model or not decryptable)", skipped_f + skipped_v)
        # Revision = digest of what was loaded: unchanged circle -> no recognizer reload.
        digest = hashlib.sha256()
        for modality, rows in (("face", face_rows or []), ("voice", voice_rows or [])):
            for row in sorted(rows, key=lambda r: (str(r.get("member_id")), r.get("model", ""))):
                digest.update(f"{modality}|{row.get('member_id')}|{row.get('model')}|".encode())
                digest.update(str(row.get("embedding_enc")).encode())
        with self._lock:
            self._known, self._wearer = {"face": face, "voice": voice}, wearer
        self._revision = digest.hexdigest()
        self._fetched_at = self._tried_at
        return True

    def summary(self) -> dict:
        """Counts only (safe for /ai/health)."""
        with self._lock:
            return {"provider": "supabase", "with_face": len(self._known["face"]),
                    "with_voice": len(self._known["voice"]), "wearer_voice": self._wearer is not None,
                    "last_error": self.last_error}
