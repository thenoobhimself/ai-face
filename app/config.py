"""All tunable settings in one place.

Every value can be overridden with an environment variable prefixed with FC_
(for example FC_MATCH_THRESHOLD=0.5) or in a .env file. Nothing is hard-coded
elsewhere, so you can tune the system without touching the code.
"""
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env", env_prefix="FC_", extra="ignore", protected_namespaces=()
    )

    # --- Input stream -------------------------------------------------------
    # RTSP URL, a webcam index ("0") or a video file path (useful for demos).
    stream_url: str = "rtsp://localhost:8554/live/osmo"
    stream_id: str = "osmo"
    # The FACEConnect user wearing the camera: only THEIR circle is loaded.
    owner_user_id: str = "demo-user"

    # --- Models -------------------------------------------------------------
    model_pack: str = "buffalo_l"  # buffalo_l (accurate) or buffalo_s (faster)
    det_size: int = 640  # detector input size: 640 = small faces, 320 = faster
    det_threshold: float = 0.5  # min detector confidence to keep a face
    use_gpu: bool = False

    # --- Live recognition ---------------------------------------------------
    min_face_px_live: int = 40  # smaller faces are ignored (unreliable)
    match_threshold: float = 0.45  # cosine similarity needed for a match (CALIBRATE!)
    match_margin: float = 0.06  # best person must beat 2nd best by this much
    max_fps: float = 10.0  # cap on processed frames per second

    # --- Tracking / temporal voting ------------------------------------------
    track_iou: float = 0.3  # box overlap needed to say "same face as before"
    track_max_age_s: float = 1.5  # forget a track not seen for this long
    vote_window: int = 7  # remember the last N per-frame decisions of a track
    vote_min: int = 3  # need N agreeing frames before saying a name
    announce_cooldown_s: float = 30.0  # don't re-announce the same person sooner

    # --- Enrollment quality gates ------------------------------------------
    min_face_px_enroll: int = 112
    min_det_score_enroll: float = 0.70
    min_sharpness_enroll: float = 60.0  # Laplacian variance on a 112x112 crop
    max_yaw_offset_enroll: float = 0.25  # 0 = perfectly frontal (see quality.py)
    min_enroll_photos: int = 3
    enroll_consistency_min: float = 0.35  # each photo vs the others' centroid

    # --- Storage ------------------------------------------------------------
    store: str = "local"  # "local" (JSON file, dev only) or "supabase"
    local_store_path: str = "data/gallery.json"
    supabase_url: str = ""
    supabase_service_key: str = ""  # service-role key: server side ONLY

    # --- Security -----------------------------------------------------------
    api_key: str = "change-me"


settings = Settings()
