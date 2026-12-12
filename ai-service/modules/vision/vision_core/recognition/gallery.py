"""In-memory gallery of the wearer's consented circle + 1:N matching.

A circle is small (tens of people, a few embeddings each), so the whole
gallery is one numpy matrix and matching is a single matrix-vector product:
well under a millisecond. No vector database or FAISS index is needed here.
"""
from __future__ import annotations

import threading
from dataclasses import dataclass

import numpy as np

from vision_core.vision.analyzer import l2_normalize

EMB_DIM = 512


@dataclass
class Identity:
    person_id: str
    name: str
    relationship: str
    embeddings: np.ndarray  # (k, 512): one row per accepted enrollment photo


@dataclass
class MatchResult:
    known: bool
    person_id: str | None
    name: str | None
    relationship: str | None
    score: float  # cosine similarity with the best person (-1..1)
    second_score: float  # best score among all OTHER people


UNKNOWN = MatchResult(False, None, None, None, 0.0, -1.0)


class Gallery:
    def __init__(self, threshold: float, margin: float):
        self.threshold = threshold
        self.margin = margin
        self._lock = threading.Lock()
        self._identities: list[Identity] = []
        self._matrix = np.zeros((0, EMB_DIM), dtype=np.float32)
        self._owner = np.zeros((0,), dtype=np.int64)  # row -> identity index

    def load(self, identities: list[Identity]) -> None:
        """Replace the whole gallery atomically (called at start and after any
        consent change, so a revoked person disappears immediately)."""
        rows, owner, kept = [], [], []
        for ident in identities:
            if ident.embeddings is None or len(ident.embeddings) == 0:
                continue
            e = l2_normalize(np.atleast_2d(ident.embeddings))
            rows.append(e)
            owner.extend([len(kept)] * len(e))
            kept.append(ident)
        matrix = np.vstack(rows).astype(np.float32) if rows else np.zeros((0, EMB_DIM), np.float32)
        with self._lock:
            self._identities, self._matrix = kept, matrix
            self._owner = np.asarray(owner, dtype=np.int64)

    def __len__(self) -> int:
        return len(self._identities)

    def match(self, embedding: np.ndarray) -> MatchResult:
        with self._lock:
            identities, matrix, owner = self._identities, self._matrix, self._owner
        if len(identities) == 0:
            return UNKNOWN

        sims = matrix @ embedding  # cosine similarity with every stored photo
        # Person score = best score over that person's photos ("max" rule).
        per_person = np.full(len(identities), -1.0, dtype=np.float32)
        np.maximum.at(per_person, owner, sims)

        order = np.argsort(per_person)[::-1]
        best = int(order[0])
        s1 = float(per_person[best])
        s2 = float(per_person[order[1]]) if len(order) > 1 else -1.0
        ident = identities[best]
        # Two conditions: similar enough to someone AND clearly more similar to
        # them than to anyone else (avoids confusing two similar-looking people).
        known = s1 >= self.threshold and (s1 - s2) >= self.margin
        if not known:
            return MatchResult(False, None, None, None, s1, s2)
        return MatchResult(True, ident.person_id, ident.name, ident.relationship, s1, s2)
