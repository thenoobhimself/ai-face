"""Unit tests for the logic that does NOT need the neural networks.
Run: pytest -q
"""
import types

import numpy as np

from vision_core.recognition.gallery import Gallery, Identity
from vision_core.recognition.pipeline import RecognitionPipeline
from vision_core.recognition.tracker import IoUTracker, iou
from vision_core.vision.analyzer import DetectedFace, l2_normalize

rng = np.random.default_rng(0)


def person_vec():
    return l2_normalize(rng.normal(size=512))


def noisy(v, noise=0.5):
    """Another 'photo' of the same person: same direction + noise."""
    return l2_normalize(v + noise * l2_normalize(rng.normal(size=512)))


def make_gallery(people, threshold=0.45, margin=0.06):
    g = Gallery(threshold, margin)
    g.load([Identity(pid, pid.title(), "friend", np.stack([noisy(v) for _ in range(4)]))
            for pid, v in people.items()])
    return g


def test_empty_gallery_is_unknown():
    assert not Gallery(0.45, 0.06).match(person_vec()).known


def test_match_known_and_reject_stranger():
    people = {"sami": person_vec(), "lina": person_vec()}
    g = make_gallery(people)
    m = g.match(noisy(people["sami"]))
    assert m.known and m.person_id == "sami" and m.score > 0.45
    stranger = g.match(person_vec())
    assert not stranger.known and stranger.score < 0.3  # random 512-d vectors are ~orthogonal


def test_margin_rule_rejects_ambiguous_match():
    base = person_vec()
    twin_a, twin_b = noisy(base, 0.1), noisy(base, 0.1)  # two very similar-looking people
    g = make_gallery({"a": twin_a, "b": twin_b}, margin=0.2)
    assert not g.match(noisy(base, 0.1)).known


def test_iou():
    a = np.array([0, 0, 10, 10.0])
    assert iou(a, a) == 1.0
    assert iou(a, np.array([20, 20, 30, 30.0])) == 0.0
    assert abs(iou(a, np.array([5, 0, 15, 10.0])) - 1 / 3) < 1e-6


def test_tracker_needs_votes_before_naming():
    people = {"sami": person_vec()}
    g = make_gallery(people)
    tr = IoUTracker(vote_window=7, vote_min=3)
    statuses = []
    for i in range(4):
        box = np.array([100 + i, 100, 200 + i, 200.0])  # face moves slightly
        tracks = tr.update([(box, g.match(noisy(people["sami"])))], now=i * 0.1)
        assert len(tracks) == 1 and tracks[0].track_id == 1  # same track all along
        statuses.append(tracks[0].status)
    assert statuses == ["pending", "pending", "known", "known"]


def test_tracker_forgets_old_tracks():
    tr = IoUTracker(max_age_s=1.0)
    g = Gallery(0.45, 0.06)
    tr.update([(np.array([0, 0, 50, 50.0]), g.match(person_vec()))], now=0.0)
    tracks = tr.update([(np.array([300, 300, 350, 350.0]), g.match(person_vec()))], now=2.0)
    assert [t.track_id for t in tracks] == [2] and len(tr._tracks) == 1


class FakeAnalyzer:
    """Pretends one face is always visible and returns a chosen embedding."""
    model_name = "fake"

    def __init__(self, emb):
        self.emb = emb

    def detect(self, image):
        return [DetectedFace(np.array([100, 100, 220, 220.0]), None, 0.9)]

    def embed(self, image, face):
        face.embedding = noisy(self.emb, 0.3)
        return face.embedding


def test_pipeline_announces_once_with_cooldown():
    people = {"sami": person_vec()}
    cfg = types.SimpleNamespace(min_face_px_live=40, stream_id="test", announce_cooldown_s=30.0)
    pipe = RecognitionPipeline(FakeAnalyzer(people["sami"]), make_gallery(people),
                               IoUTracker(vote_min=3), cfg)
    frame = np.zeros((480, 640, 3), np.uint8)
    announcements = []
    for i in range(20):
        _, events = pipe.process_frame(frame, ts=i * 0.1)
        announcements += [e for e in events if e["type"] == "recognition"]
    assert len(announcements) == 1
    assert announcements[0]["name"] == "Sami" and announcements[0]["status"] == "known"


def test_pipeline_announces_unknown_once():
    cfg = types.SimpleNamespace(min_face_px_live=40, stream_id="test", announce_cooldown_s=30.0)
    pipe = RecognitionPipeline(FakeAnalyzer(person_vec()), make_gallery({"sami": person_vec()}),
                               IoUTracker(vote_min=3), cfg)
    frame = np.zeros((480, 640, 3), np.uint8)
    names = []
    for i in range(10):
        _, events = pipe.process_frame(frame, ts=i * 0.1)
        names += [e["name"] for e in events if e["type"] == "recognition"]
    assert names == ["Unknown person"]
