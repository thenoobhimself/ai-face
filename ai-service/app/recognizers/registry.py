"""Picks the recognizers from FACE_RECOGNIZER and VOICE_RECOGNIZER (the only place that knows)."""
from __future__ import annotations

from app.config import Settings
from app.recognizers.protocols import FaceRecognizer, VoiceRecognizer


def build_face_recognizer(settings: Settings) -> FaceRecognizer | None:
    if settings.face_recognizer == "vision":
        from app.recognizers.vision_adapter import VisionFaceRecognizer

        return VisionFaceRecognizer(settings)
    if settings.face_recognizer == "dummy":
        from app.recognizers.dummy_face import DummyFaceRecognizer

        return DummyFaceRecognizer(settings)
    return None


def build_voice_recognizer(settings: Settings) -> VoiceRecognizer | None:
    if settings.voice_recognizer == "voice":
        from app.recognizers.voice_adapter import VoiceModuleRecognizer

        return VoiceModuleRecognizer(settings)
    return None
