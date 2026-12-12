"""All settings of the AI service, read from environment variables or ai-service/.env.

Variable names are the field names in upper case (FACE_RECOGNIZER=vision, ...).
See .env.example for the documented list.
"""
from __future__ import annotations

import sys
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parents[1]  # ai-service/

# The team modules live in modules/: make `voice` and `vision_core` importable.
for _path in (ROOT / "modules", ROOT / "modules" / "vision"):
    if str(_path) not in sys.path:
        sys.path.insert(0, str(_path))


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=ROOT / ".env", extra="ignore", protected_namespaces=()
    )

    # --- HTTP server ---------------------------------------------------------
    host: str = "127.0.0.1"  # behind Caddy in production: never expose 8000 publicly
    port: int = 8000
    log_level: str = "INFO"

    # --- Media input (one connection, video + audio) --------------------------
    # prod: the camera stream re-served by MediaMTX on the same machine.
    # dev: a video file with audio, or a webcam + microphone (VIDEO_FORMAT=dshow on Windows,
    #      VIDEO_SOURCE="video=Integrated Camera:audio=Microphone (Realtek(R) Audio)").
    video_source: str = "rtsp://localhost:8554/live/osmo"
    video_format: str = ""  # FFmpeg input format ("dshow", "v4l2", ...); "" = auto
    # "opencv": VIDEO_SOURCE is a webcam index ("0") read with OpenCV (some Windows webcams
    # refuse FFmpeg dshow with "I/O error"); the microphone is then read from AUDIO_SOURCE.
    audio_source: str = ""  # with VIDEO_FORMAT=opencv: "audio=Microphone (Realtek(R) Audio)"
    audio_format: str = "dshow"
    rtsp_transport: Literal["tcp", "udp"] = "tcp"
    loop_file: bool = True  # a video file restarts at the end (demos)
    # Frames are downscaled to this width before the face model. 1280 keeps the Osmo's 720p:
    # at 640, faces at 2-3 m fall under MIN_FACE_PX and are dropped (detection still runs at
    # DET_SIZE, only alignment/embedding use the full frame).
    frame_max_width: int = 1280
    face_fps: float = 5.0  # face frames processed per second (latest frame only)
    audio_chunk_ms: int = 200
    reconnect_min_s: float = 1.0
    reconnect_max_s: float = 10.0
    # DEV ONLY: GET /ai/preview.mjpg streams the processed frames so /camera can show the
    # webcam the service is reading (a Windows webcam cannot be opened twice). Refused when
    # the request comes through a proxy (Caddy) or from another machine. Never in production.
    dev_preview: bool = False
    preview_fps: float = 15.0
    # DEV ONLY: add the best face similarity of the last 5 s to the stats log, to calibrate
    # MATCH_THRESHOLD. No person_id or name is logged with it.
    log_similarity: bool = False

    # --- Recognizers -----------------------------------------------------------
    face_recognizer: Literal["vision", "dummy", "none"] = "vision"
    voice_recognizer: Literal["voice", "none"] = "voice"
    # vision: "onnx" runs the InsightFace buffalo_l models with onnxruntime only (no C++ build,
    # works on Windows and ARM); "insightface" uses the insightface package if installed.
    face_analyzer: Literal["onnx", "insightface"] = "onnx"
    models_dir: Path = Path.home() / ".insightface" / "models"  # buffalo_l/, yunet/
    model_pack: str = "buffalo_l"
    det_size: int = 640
    det_threshold: float = 0.5
    min_face_px: int = 32  # in the downscaled frame
    match_threshold: float = 0.45  # cosine similarity (CALIBRATE with vision scripts/calibrate.py)
    match_margin: float = 0.06
    face_confidence_top: float = 0.75  # similarity mapped to confidence 1.0 (same scale as voice)
    track_iou: float = 0.3
    track_max_age_s: float = 1.5
    vote_window: int = 7
    vote_min: int = 3
    announce_cooldown_s: float = 30.0
    voice_threshold: float = 0.45
    voice_margin: float = 0.07
    voice_cooldown_s: float = 60.0
    # dummy face recognizer (offline tests): fake identities, default = web mock demo circle
    dummy_person_ids: str = "p_demo_sami,p_demo_lina,p_demo_karim"

    # --- Circle (enrolled embeddings) -------------------------------------------
    # local: data/circle.json filled by scripts/enroll_local.py (current demo, default)
    # supabase: the owner's consented circle (get_circle_templates), encrypted templates
    circle_provider: Literal["local", "supabase"] = "local"
    circle_path: Path = ROOT / "data" / "circle.json"  # biometric data: git-ignored
    circle_reload_s: float = 5.0  # the file is re-read when it changes (enrollment, removal)

    # --- Supabase (CIRCLE_PROVIDER=supabase, and the /ai/enroll endpoints) ----------
    supabase_url: str = ""
    supabase_service_role_key: SecretStr = SecretStr("")  # server only: bypasses RLS
    # AES-256-GCM key for templates, base64 of 32 random bytes. Kept OUT of Supabase.
    embedding_key: SecretStr = SecretStr("")
    embedding_key_id: int = 1
    owner_id: str = ""  # hackathon: auth uid of the single demo owner whose circle is loaded
    circle_refresh_s: float = 10.0  # Supabase circle refresh (revocations seen within this delay)
    circle_stale_max_s: float = 120.0  # Supabase unreachable this long -> circle emptied
    # Enrollment uploads (kept in memory, never written to disk)
    enroll_max_photos: int = 5
    enroll_max_photo_mb: float = 8.0
    enroll_max_audio_mb: float = 10.0

    @property
    def dummy_ids(self) -> list[str]:
        return [p.strip() for p in self.dummy_person_ids.split(",") if p.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
