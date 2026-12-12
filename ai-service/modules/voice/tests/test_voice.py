"""Decision logic tests. The models are replaced by fakes: no download, no voice data.

Fake audio convention: the sample value says who speaks (0 = silence).
"""
import sys
from pathlib import Path

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))  # ai-service/modules: makes `voice` importable

from voice import SAMPLE_RATE, EnrollmentError, LiveRecognizer, enroll, recognize
from voice.vad import FRAME

# `voice.enroll` is the function: the module of the same name is reached this way.
enroll_module, live_module, recognize_module = (
    sys.modules[f"voice.{name}"] for name in ("enroll", "live", "recognize")
)


def unit(i):
    v = np.zeros(192, np.float32)
    v[i] = 1
    return v


LEVELS = {0.1: unit(0), 0.2: unit(1), 0.3: unit(2), 0.4: unit(3)}
SAMI, LINA, WEARER, STRANGER = LEVELS
KNOWN = {"sami": unit(0), "lina": unit(1)}


def fake_embed(audio):
    total = sum(np.mean(np.isclose(audio, level)) * v for level, v in LEVELS.items())
    return (total / np.linalg.norm(total)).astype(np.float32)


class FakeVad:
    def reset(self):
        pass

    def probability(self, frame):
        return float(np.abs(frame).mean() > 0.05)


@pytest.fixture(autouse=True)
def fakes(monkeypatch):
    for module in (enroll_module, live_module, recognize_module):
        monkeypatch.setattr(module, "embed", fake_embed)
    monkeypatch.setattr(live_module, "warm_up", lambda: None)
    monkeypatch.setattr(live_module, "VoiceActivityDetector", FakeVad)
    monkeypatch.setattr(
        enroll_module,
        "speech_probabilities",
        lambda a: (np.abs(a[: len(a) // FRAME * FRAME]).reshape(-1, FRAME).mean(1) > 0.05) * 1.0,
    )


def say(level, seconds):
    return np.full(int(seconds * SAMPLE_RATE), level, np.float32)


def feed(recognizer, *parts, start=0.0, chunk=3200):
    audio = np.concatenate(parts)
    events = []
    for i in range(0, len(audio), chunk):
        events += recognizer.process(audio[i : i + chunk], start + i / SAMPLE_RATE)
    return events


# --- recognize ---


def test_recognize_known_and_unknown():
    assert recognize(say(SAMI, 2), KNOWN)["person_id"] == "sami"
    unknown = recognize(say(STRANGER, 2), KNOWN)
    assert unknown["person_id"] is None and unknown["name_key"] == "Unknown"
    assert unknown["confidence"] < 0.5


def test_recognize_ambiguous_is_unknown():
    mixed = np.concatenate([say(SAMI, 1), say(LINA, 1)])
    assert recognize(mixed, KNOWN)["person_id"] is None


def test_recognize_empty_circle_and_silence():
    assert recognize(say(SAMI, 2), {})["person_id"] is None
    assert recognize(say(0, 2), KNOWN)["person_id"] is None


def test_recognize_rejects_int16_audio():
    with pytest.raises(ValueError):
        recognize(np.ones(32000, np.int16), KNOWN)


# --- enroll ---


def test_enroll_returns_normalized_embedding():
    vector = enroll(np.concatenate([say(SAMI, 12), say(0, 1)]))
    assert vector.shape == (192,) and vector.dtype == np.float32
    assert np.linalg.norm(vector) == pytest.approx(1, abs=1e-5)


@pytest.mark.parametrize(
    "audio, reason",
    [
        (say(SAMI, 5), "too_short"),
        (say(1.0, 12), "clipping"),
        (np.concatenate([say(SAMI, 10), say(0.045, 2)]), "too_noisy"),
        (np.concatenate([say(SAMI, 10), say(LINA, 10), say(0, 1)]), "several_speakers"),
        (np.full(16000, np.nan, np.float32), "invalid_audio"),
    ],
)
def test_enroll_refusals(audio, reason):
    with pytest.raises(EnrollmentError) as error:
        enroll(audio)
    assert error.value.reason == reason


# --- live ---


@pytest.mark.parametrize("chunk", [160, 1600, 3200, 5000, 8000])
def test_live_announces_once_in_time(chunk):
    events = feed(LiveRecognizer(KNOWN), say(0, 1), say(SAMI, 8), start=1000.0, chunk=chunk)
    assert [e["person_id"] for e in events] == ["sami"]
    assert events[0]["type"] == "voice"
    assert events[0]["time"] - 1001.0 < 2.5


def test_live_ignores_stranger_wearer_and_short_speech():
    recognizer = LiveRecognizer(KNOWN, wearer=unit(2))
    parts = [say(STRANGER, 5), say(0, 1), say(WEARER, 5), say(0, 1), say(SAMI, 1.2), say(0, 1)]
    assert feed(recognizer, *parts) == []


def test_live_wearer_similar_to_a_contact_is_not_announced():
    close = (unit(0) + 0.3 * unit(5)) / np.linalg.norm(unit(0) + 0.3 * unit(5))
    assert feed(LiveRecognizer(KNOWN, wearer=close), say(SAMI, 6)) == []


def test_live_cooldown():
    recognizer = LiveRecognizer(KNOWN, cooldown_s=60)
    assert len(feed(recognizer, say(SAMI, 4), say(0, 1), start=0)) == 1
    assert feed(recognizer, say(SAMI, 4), say(0, 1), start=30) == []
    assert len(feed(recognizer, say(SAMI, 4), say(0, 1), start=70)) == 1


def test_live_two_people_in_turn():
    events = feed(LiveRecognizer(KNOWN), say(SAMI, 4), say(0, 1), say(LINA, 4))
    assert [e["person_id"] for e in events] == ["sami", "lina"]


def test_live_interruption_does_not_join_two_turns():
    recognizer = LiveRecognizer(KNOWN)
    assert feed(recognizer, say(SAMI, 1.6), start=0) == []
    assert feed(recognizer, say(SAMI, 1.6), start=20) == []


def test_live_withdrawn_consent_is_immediate():
    recognizer = LiveRecognizer(KNOWN)
    recognizer.update_known({"lina": unit(1)})
    assert feed(recognizer, say(SAMI, 6)) == []
