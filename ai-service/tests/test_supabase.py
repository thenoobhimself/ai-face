"""CIRCLE_PROVIDER=supabase: template encryption, circle provider and /ai/enroll endpoints,
against a fake Supabase (no network, no model)."""
from __future__ import annotations

import base64
import io
import os
import sys
import wave
from pathlib import Path

import numpy as np
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.circle import SupabaseProvider  # noqa: E402
from app.config import Settings  # noqa: E402
from app.crypto import (  # noqa: E402
    TemplateCipher, TemplateCryptoError, associated_data, bytea_hex, from_bytea, load_key,
)
from app.enroll import EnrollmentService, reason_code  # noqa: E402
from app.enroll import router as enroll_router  # noqa: E402
from app.supabase_rpc import SupabaseRpcError  # noqa: E402

OWNER = "dbf10986-0000-0000-0000-000000000001"
TICKET = "T" * 43
FACE_MODEL = "insightface/buffalo_l"
VOICE_MODEL = "speechbrain/spkrec-ecapa-voxceleb"


def unit(n: int, seed: int) -> np.ndarray:
    v = np.random.default_rng(seed).normal(size=n).astype(np.float32)
    return v / np.linalg.norm(v)


@pytest.fixture
def cipher() -> TemplateCipher:
    return TemplateCipher(os.urandom(32))


class FakeRpc:
    """Records calls; answers get_circle_templates from `rows`, tickets from `tickets`."""

    def __init__(self):
        self.calls: list[tuple[str, dict]] = []
        self.rows = {"face": [], "voice": []}
        self.tickets: dict[str, dict] = {}
        self.fail: Exception | None = None

    def call(self, name, params=None):
        self.calls.append((name, params or {}))
        if self.fail:
            raise self.fail
        if name == "get_circle_templates":
            return list(self.rows[params["modality"]])
        if name == "validate_enrollment_ticket":
            info = self.tickets.pop(params["ticket"], None)
            if info is None:
                raise SupabaseRpcError("invalid_or_expired_ticket", 400)
            return info
        if name == "save_template":
            return "template-uuid"
        raise AssertionError(name)


def template_row(cipher, member_id, modality, model, vectors, is_wearer=False):
    dim = vectors.shape[-1]
    blob = cipher.encrypt(vectors, associated_data(OWNER, member_id, modality, model, dim))
    return {"member_id": member_id, "display_name": "x", "relationship": "", "model": model,
            "dim": dim, "embedding_enc": bytea_hex(blob), "is_wearer": is_wearer}


# ---------------------------------------------------------------- crypto
def test_cipher_roundtrip_and_binding(cipher):
    vectors = np.stack([unit(512, i) for i in range(4)])
    aad = associated_data(OWNER, "m1", "face", FACE_MODEL, 512)
    blob = cipher.encrypt(vectors, aad)
    assert 29 <= len(blob) <= 65536  # backend ciphertext bounds (API.md)
    assert vectors.tobytes() not in blob
    np.testing.assert_array_equal(cipher.decrypt(from_bytea(bytea_hex(blob)), aad, 512), vectors)
    # copied onto another member's row, or with another key: refused
    with pytest.raises(TemplateCryptoError):
        cipher.decrypt(blob, associated_data(OWNER, "m2", "face", FACE_MODEL, 512), 512)
    with pytest.raises(TemplateCryptoError):
        TemplateCipher(os.urandom(32)).decrypt(blob, aad, 512)
    with pytest.raises(TemplateCryptoError):
        cipher.decrypt(blob[:-1] + bytes([blob[-1] ^ 1]), aad, 512)


def test_load_key_requires_32_bytes():
    assert len(load_key(base64.b64encode(os.urandom(32)).decode())) == 32
    with pytest.raises(ValueError):
        load_key(base64.b64encode(os.urandom(16)).decode())


# ---------------------------------------------------------------- provider
def test_provider_loads_decrypts_filters_and_sees_revocation(cipher):
    rpc = FakeRpc()
    faces = np.stack([unit(512, 1), unit(512, 2), unit(512, 3)])
    rpc.rows["face"] = [template_row(cipher, "m1", "face", FACE_MODEL, faces),
                        template_row(cipher, "m9", "face", "other/model", unit(512, 9)[None])]
    rpc.rows["voice"] = [template_row(cipher, "m1", "voice", VOICE_MODEL, unit(192, 4)[None]),
                         template_row(cipher, None, "voice", VOICE_MODEL, unit(192, 5)[None], is_wearer=True)]
    now = [0.0]
    provider = SupabaseProvider(rpc, cipher, OWNER, refresh_s=10, clock=lambda: now[0])
    provider.face_model_name, provider.voice_model_name = FACE_MODEL, VOICE_MODEL

    rev1 = provider.revision()
    assert set(provider.get_known("face")) == {"m1"}  # other model ignored
    assert provider.get_known("face")["m1"].shape == (3, 512)
    assert provider.get_known("voice")["m1"].shape == (192,)
    assert provider.get_wearer() is not None
    assert rpc.calls[0] == ("get_circle_templates", {"owner_id": OWNER, "modality": "face"})

    # refresh is rate-limited, unless invalidated (after an enrollment)
    calls = len(rpc.calls)
    now[0] = 5
    assert provider.revision() == rev1 and len(rpc.calls) == calls
    rpc.rows["face"] = []  # member revoked
    rpc.rows["voice"] = rpc.rows["voice"][1:]
    provider.invalidate()
    rev2 = provider.revision()
    assert rev2 != rev1
    assert provider.get_known("face") == {} and provider.get_known("voice") == {}
    assert provider.get_wearer() is not None


def test_provider_fails_closed_when_supabase_is_unreachable(cipher):
    rpc = FakeRpc()
    rpc.rows["face"] = [template_row(cipher, "m1", "face", FACE_MODEL, unit(512, 1)[None])]
    now = [0.0]
    provider = SupabaseProvider(rpc, cipher, OWNER, refresh_s=10, stale_max_s=60, clock=lambda: now[0])
    provider.revision()
    rpc.fail = SupabaseRpcError("network_ConnectError", 0)
    now[0] = 30
    provider.revision()
    assert provider.get_known("face")  # short outage: keep recognizing
    now[0] = 70
    provider.revision()
    assert provider.get_known("face") == {}  # too long: a revocation may have been missed


# ---------------------------------------------------------------- enrollment endpoints
class FakeAnalyzer:
    model_name = FACE_MODEL


def make_client(cipher, rpc, saved):
    settings = Settings(_env_file=None, owner_id=OWNER)
    app = FastAPI()
    app.include_router(enroll_router)
    app.state.enrollment = EnrollmentService(settings, rpc, cipher, lambda: FakeAnalyzer(),
                                             lambda: saved.append(True))
    return TestClient(app)


def fake_enroll_images(good: int, bad: int):
    from vision_core.recognition.enrollment import EnrollmentResult

    def run(analyzer, images, cfg):
        res = EnrollmentResult()
        for i, _ in enumerate(images):
            ok = i < good
            res.reports.append({"file": f"photo_{i + 1}", "ok": ok,
                                "reasons": [] if ok else ["photo is blurry"]})
            if ok:
                res.embeddings.append(unit(512, i))
        return res

    return run


def test_face_enrollment_rejects_bad_photos_without_burning_the_ticket(cipher, monkeypatch):
    import vision_core.recognition.enrollment as enrollment

    monkeypatch.setattr(enrollment, "enroll_images", fake_enroll_images(good=2, bad=2))
    rpc, saved = FakeRpc(), []
    rpc.tickets[TICKET] = {"member_id": "m1", "owner_id": OWNER, "modality": "face"}
    client = make_client(cipher, rpc, saved)
    files = [("photos", (f"p{i}.jpg", b"jpeg", "image/jpeg")) for i in range(4)]
    response = client.post("/ai/enroll/face", data={"ticket": TICKET}, files=files)
    assert response.status_code == 422
    body = response.json()
    assert body["error"] == "not_enough_good_photos" and body["accepted"] == 2
    assert body["photos"][3] == {"index": 3, "ok": False, "reasons": ["blurry"]}
    assert rpc.calls == [] and not saved  # ticket untouched: retake allowed


def test_face_enrollment_validates_encrypts_saves_and_reloads(cipher, monkeypatch):
    import vision_core.recognition.enrollment as enrollment

    monkeypatch.setattr(enrollment, "enroll_images", fake_enroll_images(good=3, bad=1))
    rpc, saved = FakeRpc(), []
    rpc.tickets[TICKET] = {"member_id": "m1", "owner_id": OWNER, "modality": "face"}
    client = make_client(cipher, rpc, saved)
    files = [("photos", (f"p{i}.jpg", b"jpeg", "image/jpeg")) for i in range(4)]
    response = client.post("/ai/enroll/face", data={"ticket": TICKET}, files=files)
    assert response.status_code == 200, response.text
    assert response.json()["accepted"] == 3
    (name, params), = [c for c in rpc.calls if c[0] == "save_template"]
    assert params["member_id"] == "m1" and params["is_wearer"] is False
    assert params["modality"] == "face" and params["dim"] == 512 and params["model"] == FACE_MODEL
    assert params["quality"] == {"accepted": 3, "submitted": 4}
    vectors = cipher.decrypt(from_bytea(params["embedding_enc"]),
                             associated_data(OWNER, "m1", "face", FACE_MODEL, 512), 512)
    assert vectors.shape == (3, 512)
    assert saved == [True]

    # the same ticket cannot be used twice
    again = client.post("/ai/enroll/face", data={"ticket": TICKET}, files=files)
    assert again.status_code == 400 and again.json()["error"] == "invalid_or_expired_ticket"


def wav_bytes(seconds: float = 1.0) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(16000)
        t = np.arange(int(16000 * seconds)) / 16000
        w.writeframes((np.sin(2 * np.pi * 220 * t) * 8000).astype("<i2").tobytes())
    return buf.getvalue()


def test_voice_enrollment_wearer_and_rejection(cipher, monkeypatch):
    import voice
    from voice import EnrollmentError

    rpc, saved = FakeRpc(), []
    client = make_client(cipher, rpc, saved)

    def reject(audio):
        raise EnrollmentError("too_short", "1.0 s of speech")

    monkeypatch.setattr(voice, "enroll", reject)
    response = client.post("/ai/enroll/voice", data={"ticket": TICKET},
                           files={"audio": ("rec.wav", wav_bytes(), "audio/wav")})
    assert response.status_code == 422 and response.json()["reason"] == "too_short"
    assert rpc.calls == []

    monkeypatch.setattr(voice, "enroll", lambda audio: unit(192, 7))
    rpc.tickets[TICKET] = {"member_id": None, "owner_id": OWNER, "modality": "voice"}
    response = client.post("/ai/enroll/voice", data={"ticket": TICKET},
                           files={"audio": ("rec.wav", wav_bytes(), "audio/wav")})
    assert response.status_code == 200, response.text
    (_, params), = [c for c in rpc.calls if c[0] == "save_template"]
    assert params["member_id"] is None and params["is_wearer"] is True and params["dim"] == 192
    assert saved == [True]


def test_enrollment_input_checks(cipher):
    rpc, saved = FakeRpc(), []
    client = make_client(cipher, rpc, saved)
    bad = client.post("/ai/enroll/voice", data={"ticket": "short"},
                      files={"audio": ("rec.wav", wav_bytes(), "audio/wav")})
    assert bad.status_code == 400
    garbage = client.post("/ai/enroll/voice", data={"ticket": TICKET},
                          files={"audio": ("rec.webm", b"not audio", "audio/webm")})
    assert garbage.status_code == 422 and garbage.json()["reason"] == "invalid_audio"
    assert rpc.calls == []
    assert reason_code("face too small (20px < 80px): come closer") == "too_small"


def test_enrollment_disabled_with_local_provider():
    app = FastAPI()
    app.include_router(enroll_router)
    app.state.enrollment = None
    response = TestClient(app).post("/ai/enroll/voice", data={"ticket": TICKET},
                                    files={"audio": ("rec.wav", b"x", "audio/wav")})
    assert response.status_code == 503
