"""Smoke tests: contract, circle file, recognizer adapters, WebSocket. No camera, no model
download needed (the real-model test is skipped when the models are absent).

Run from ai-service/:  python -m pytest -q
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import pytest
from pydantic import ValidationError

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.circle import LocalJsonProvider, decode, encode  # noqa: E402
from app.config import Settings  # noqa: E402
from app.recognizers.dummy_face import DummyFaceRecognizer  # noqa: E402
from app.recognizers.onnx_face import ARCFACE_DST, similarity_transform  # noqa: E402
from app.recognizers.protocols import readable_confidence  # noqa: E402
from app.recognizers.vision_adapter import VisionFaceRecognizer  # noqa: E402
from app.schemas import FaceEvent, TrackItem, TracksMessage, VoiceEvent, clamp_bbox  # noqa: E402
from vision_core.vision.analyzer import DetectedFace, l2_normalize  # noqa: E402


def make_settings(tmp_path: Path, **overrides) -> Settings:
    base = dict(_env_file=None, circle_path=tmp_path / "circle.json", face_recognizer="none",
                voice_recognizer="none", video_source=str(tmp_path / "missing.mp4"), reconnect_min_s=5)
    return Settings(**{**base, **overrides})


# ---------------------------------------------------------------- contract
def test_events_forbid_names_and_validate_ranges():
    FaceEvent(person_id="p1", confidence=0.9, time=1.0, bbox=[0.1, 0.1, 0.5, 0.5])
    with pytest.raises(ValidationError):
        FaceEvent(person_id="p1", confidence=0.9, time=1.0, bbox=[0, 0, 1, 1], name="Sami")
    with pytest.raises(ValidationError):
        FaceEvent(person_id="p1", confidence=0.9, time=1.0, bbox=[0, 0, 640, 480])  # pixels
    with pytest.raises(ValidationError):
        VoiceEvent(person_id="", confidence=0.9, time=1.0)
    with pytest.raises(ValidationError):
        VoiceEvent(person_id="p1", confidence=1.5, time=1.0)


def test_tracks_message_shape():
    msg = TracksMessage(time=2.0, tracks=[TrackItem(track_id=1, status="unknown", person_id=None,
                                                    bbox=[0, 0, 0.5, 0.5])])
    assert msg.model_dump() == {"type": "tracks", "time": 2.0, "tracks": [
        {"track_id": 1, "status": "unknown", "person_id": None, "bbox": [0, 0, 0.5, 0.5]}]}


def test_clamp_bbox_normalizes_and_clamps():
    assert clamp_bbox([-10, 48, 320, 600], 640, 480) == [0.0, 0.1, 0.5, 1.0]


def test_readable_confidence_matches_voice_scale():
    assert readable_confidence(0.45, 0.45, 0.75) == pytest.approx(0.5)
    assert readable_confidence(0.9, 0.45, 0.75) == pytest.approx(1.0)
    assert readable_confidence(0.0, 0.45, 0.75) == 0.0


# ---------------------------------------------------------------- circle
def test_circle_round_trip(tmp_path):
    circle = LocalJsonProvider(tmp_path / "circle.json")
    assert circle.get_known("face") == {} and circle.get_wearer() is None
    face = [l2_normalize(np.arange(512, dtype=np.float32) + i) for i in range(3)]
    voice = l2_normalize(np.ones(192))
    circle.save_face("p1", face, "insightface/buffalo_l")
    circle.save_voice("p1", voice)
    circle.save_wearer_voice(voice)
    assert circle.get_known("face")["p1"].shape == (3, 512)
    np.testing.assert_allclose(circle.get_known("voice")["p1"], voice)
    np.testing.assert_allclose(circle.get_wearer(), voice)
    assert circle.summary() == {"people": 1, "with_face": 1, "with_voice": 1, "wearer_voice": True}
    with pytest.raises(ValueError):
        circle.save_face("p2", face, "insightface/buffalo_s")  # embeddings of two models never mix
    rev = circle.revision()
    circle.remove("p1")
    assert circle.revision() != rev and circle.get_known("face") == {}
    np.testing.assert_array_equal(decode(encode(voice)), voice)


# ---------------------------------------------------------------- vision adapter
class FakeAnalyzer:
    """One face at a fixed place whose embedding is the given person's vector."""

    model_name = "insightface/buffalo_l"

    def __init__(self, vector):
        self.vector = vector

    def detect(self, image):
        return [DetectedFace(bbox=np.array([64, 48, 192, 240], np.float32), kps=None, det_score=0.99)]

    def embed(self, image, face):
        face.embedding = self.vector
        return self.vector


def test_vision_adapter_maps_to_contract(tmp_path):
    rng = np.random.default_rng(0)
    sami = l2_normalize(rng.normal(size=512))
    circle = LocalJsonProvider(tmp_path / "circle.json")
    circle.save_face("p_demo_sami", [sami, sami], "insightface/buffalo_l")
    rec = VisionFaceRecognizer(make_settings(tmp_path, face_recognizer="vision"), analyzer=FakeAnalyzer(sami))
    rec.update_circle(circle)
    assert rec.known_count == 1

    frame = np.zeros((480, 640, 3), np.uint8)
    out = [rec.process(frame, 100.0 + i * 0.2) for i in range(3)]  # vote_min = 3
    assert [type(m).__name__ for m in out[0]] == ["TracksMessage"]
    assert out[0][0].tracks[0].status == "pending" and out[0][0].tracks[0].person_id is None
    face = [m for m in out[2] if isinstance(m, FaceEvent)]
    assert len(face) == 1 and face[0].person_id == "p_demo_sami"
    assert face[0].bbox == [0.1, 0.1, 0.3, 0.5] and face[0].confidence == pytest.approx(1.0)
    tracks = [m for m in out[2] if isinstance(m, TracksMessage)][0]
    assert tracks.tracks[0].status == "known" and tracks.tracks[0].person_id == "p_demo_sami"
    assert "Sami" not in "".join(m.model_dump_json() for m in out[2])
    # announced once per track
    assert not [m for m in rec.process(frame, 101.0) if isinstance(m, FaceEvent)]
    # a new app client connects: the person already in view is announced again
    rec.reannounce()
    again = [m for m in rec.process(frame, 101.2) if isinstance(m, FaceEvent)]
    assert len(again) == 1 and again[0].person_id == "p_demo_sami"
    assert rec.last_faces == 1 and rec.last_best == pytest.approx(1.0)


def test_vision_adapter_ignores_other_model(tmp_path):
    circle = LocalJsonProvider(tmp_path / "circle.json")
    circle.save_face("p1", [l2_normalize(np.ones(512))], "insightface/buffalo_s")
    rec = VisionFaceRecognizer(make_settings(tmp_path), analyzer=FakeAnalyzer(l2_normalize(np.ones(512))))
    rec.update_circle(circle)
    assert rec.known_count == 0


# ---------------------------------------------------------------- dummy recognizer
class FakeYuNet:
    def setInputSize(self, size):
        self.size = size

    def detect(self, frame):
        return 1, np.array([[400, 100, 100, 120, 0.9], [50, 100, 100, 120, 0.9]], np.float32)


def test_dummy_assigns_ids_left_to_right_and_announces_once(tmp_path):
    rec = DummyFaceRecognizer(make_settings(tmp_path, dummy_person_ids="a,b"), detector=FakeYuNet())
    frame = np.zeros((480, 640, 3), np.uint8)
    first = rec.process(frame, 1.0)
    assert [e.person_id for e in first if isinstance(e, FaceEvent)] == ["a", "b"]
    assert [t.person_id for t in first[-1].tracks] == ["a", "b"]
    assert not [e for e in rec.process(frame, 1.2) if isinstance(e, FaceEvent)]


# ---------------------------------------------------------------- onnx analyzer
def test_similarity_transform_identity():
    m = similarity_transform(ARCFACE_DST.astype(np.float64), ARCFACE_DST.astype(np.float64))
    np.testing.assert_allclose(m, [[1, 0, 0], [0, 1, 0]], atol=1e-6)
    moved = ARCFACE_DST * 2 + 10
    m = similarity_transform(moved.astype(np.float64), ARCFACE_DST.astype(np.float64))
    np.testing.assert_allclose(m, [[0.5, 0, -5], [0, 0.5, -5]], atol=1e-6)


def test_onnx_analyzer_real_models_if_downloaded():
    settings = Settings(_env_file=None)
    if not (settings.models_dir / settings.model_pack / "det_10g.onnx").exists():
        pytest.skip("buffalo_l not downloaded (python scripts/download_models.py)")
    from app.recognizers.onnx_face import OnnxFaceAnalyzer

    analyzer = OnnxFaceAnalyzer(settings.models_dir, settings.model_pack)
    assert analyzer.detect(np.full((480, 640, 3), 127, np.uint8)) == []


# ---------------------------------------------------------------- service
def test_websocket_broadcast_and_health(tmp_path):
    from fastapi.testclient import TestClient

    from app.main import create_app

    with TestClient(create_app(make_settings(tmp_path))) as client:
        health = client.get("/ai/health").json()
        assert health["status"] == "ok" and health["face"]["recognizer"] == "none"
        assert client.get("/ai/preview.mjpg").status_code == 404  # dev preview off by default
        with client.websocket_connect("/ai/ws") as ws:
            client.app.state.broadcaster.publish(VoiceEvent(person_id="p1", confidence=0.8, time=3.0))
            assert ws.receive_json() == {"type": "voice", "person_id": "p1", "confidence": 0.8, "time": 3.0}
