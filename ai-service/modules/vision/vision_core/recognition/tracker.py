"""Follow each face across frames and decide its identity by vote.

Why: a single frame can be blurry or badly angled and give a wrong match.
Instead of trusting one frame, we follow the same face (a "track") over time
and only say a name once several frames agree. This removes most flicker
and false announcements, and lets us announce each person once instead of
10 times per second.

Matching boxes between frames uses IoU (Intersection over Union): the area
where two boxes overlap divided by the area they cover together. 1 = same
box, 0 = no overlap.
"""
from __future__ import annotations

from collections import Counter, deque
from dataclasses import dataclass, field

import numpy as np

from vision_core.recognition.gallery import MatchResult


@dataclass
class Track:
    track_id: int
    bbox: np.ndarray
    first_seen: float
    last_seen: float
    votes: deque = field(default_factory=deque)  # (person_id or None, score, MatchResult)
    status: str = "pending"  # pending -> known | unknown
    person_id: str | None = None
    name: str | None = None
    relationship: str | None = None
    confidence: float = 0.0
    announced_person: str | None = None  # last person announced for this track
    announced_unknown: bool = False


def iou(a: np.ndarray, b: np.ndarray) -> float:
    ix1, iy1 = max(a[0], b[0]), max(a[1], b[1])
    ix2, iy2 = min(a[2], b[2]), min(a[3], b[3])
    inter = max(0.0, ix2 - ix1) * max(0.0, iy2 - iy1)
    union = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter
    return float(inter / union) if union > 0 else 0.0


class IoUTracker:
    def __init__(self, iou_threshold=0.3, max_age_s=1.5, vote_window=7, vote_min=3):
        self.iou_threshold = iou_threshold
        self.max_age_s = max_age_s
        self.vote_window = vote_window
        self.vote_min = vote_min
        self._tracks: dict[int, Track] = {}
        self._next_id = 1

    def update(self, detections: list[tuple[np.ndarray, MatchResult]], now: float) -> list[Track]:
        """detections: (bbox, match) for every face in the current frame.
        Returns the tracks visible in this frame."""
        tracks = list(self._tracks.values())
        # Greedy assignment: highest-overlap pairs first.
        pairs = sorted(
            ((iou(t.bbox, d[0]), ti, di) for ti, t in enumerate(tracks) for di, d in enumerate(detections)),
            reverse=True,
        )
        used_t, used_d, visible = set(), set(), []
        for score, ti, di in pairs:
            if score < self.iou_threshold:
                break
            if ti in used_t or di in used_d:
                continue
            used_t.add(ti)
            used_d.add(di)
            visible.append(self._add_observation(tracks[ti], *detections[di], now))
        for di, det in enumerate(detections):
            if di not in used_d:
                t = Track(self._next_id, det[0], now, now, deque(maxlen=self.vote_window))
                self._tracks[t.track_id] = t
                self._next_id += 1
                visible.append(self._add_observation(t, *det, now))
        # Forget faces that left the picture.
        for tid in [tid for tid, t in self._tracks.items() if now - t.last_seen > self.max_age_s]:
            del self._tracks[tid]
        return visible

    def _add_observation(self, t: Track, bbox, match: MatchResult, now: float) -> Track:
        t.bbox, t.last_seen = bbox, now
        t.votes.append((match.person_id if match.known else None, match.score, match))
        self._resolve(t)
        return t

    def _resolve(self, t: Track) -> None:
        counts = Counter(pid for pid, _, _ in t.votes if pid is not None)
        if counts:
            pid, n = counts.most_common(1)[0]
            if n >= self.vote_min:
                scores = [s for p, s, _ in t.votes if p == pid]
                last = next(m for p, _, m in reversed(t.votes) if p == pid)
                t.status, t.person_id, t.name, t.relationship = "known", pid, last.name, last.relationship
                t.confidence = float(np.mean(scores))
                return
        unknown_votes = sum(1 for pid, _, _ in t.votes if pid is None)
        if unknown_votes >= self.vote_min:
            t.status, t.person_id, t.name, t.relationship = "unknown", None, None, None
            t.confidence = float(np.mean([s for p, s, _ in t.votes if p is None]))
        else:
            t.status = "pending"
