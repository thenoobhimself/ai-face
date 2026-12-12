"""POST /ai/enroll/face and /ai/enroll/voice: guest (or wearer) enrollment with a ticket.

Flow (supabase/API.md, "AI enrollment and recognition"):
  1. check the upload in memory (quality, embeddings) BEFORE touching the ticket, so a bad
     photo or recording can be retaken without burning the single-use ticket;
  2. validate_enrollment_ticket (service role) -> authoritative owner / member / modality;
  3. encrypt the embedding(s) (AES-256-GCM, app/crypto.py) and save_template;
  4. refresh the recognition circle at once (the guest is recognized within seconds).

Privacy: photos and audio stay in memory for the duration of the request; nothing is written
to disk; tickets, media, embeddings and ciphertext are never logged. Responses contain
quality reasons only.
"""
from __future__ import annotations

import asyncio
import io
import logging
import re
import threading
from typing import Callable

import numpy as np
from fastapi import APIRouter, Form, HTTPException, Request, UploadFile
from fastapi.responses import JSONResponse

from app.config import Settings
from app.crypto import TemplateCipher, associated_data, bytea_hex
from app.supabase_rpc import SupabaseRpc, SupabaseRpcError

log = logging.getLogger(__name__)
router = APIRouter(prefix="/ai/enroll")

TICKET_RE = re.compile(r"^[A-Za-z0-9_-]{43}$")
FACE_DIM, VOICE_DIM = 512, 192

# vision_core reason text -> stable code (the web app translates codes, never shows raw text)
REASON_CODES = [
    ("not a readable image", "unreadable"),
    ("no face", "no_face"),
    ("faces found", "several_faces"),
    ("too small", "too_small"),
    ("not clearly visible", "not_visible"),
    ("blurry", "blurry"),
    ("head turned", "head_turned"),
    ("same person", "different_person"),
]


def reason_code(text: str) -> str:
    return next((code for needle, code in REASON_CODES if needle in text), "other")


class EnrollError(Exception):
    def __init__(self, status: int, error: str, **extra):
        super().__init__(error)
        self.status, self.body = status, {"ok": False, "error": error, **extra}


class EnrollmentService:
    def __init__(self, settings: Settings, rpc: SupabaseRpc, cipher: TemplateCipher,
                 face_analyzer: Callable[[], object], on_saved: Callable[[], None]):
        self.s, self.rpc, self.cipher = settings, rpc, cipher
        self._face_analyzer = face_analyzer
        self._on_saved = on_saved
        self._busy = threading.Semaphore(1)  # one enrollment at a time (CPU next to live recognition)

    # ------------------------------------------------------------------ ticket + save
    def _validate(self, ticket: str, modality: str) -> dict:
        try:
            info = self.rpc.call("validate_enrollment_ticket", {"ticket": ticket})
        except SupabaseRpcError as error:
            if error.code in ("invalid_ticket", "invalid_or_expired_ticket"):
                raise EnrollError(400, "invalid_or_expired_ticket") from None
            if error.code == "consent_required":
                raise EnrollError(403, "consent_required") from None
            log.warning("Ticket validation failed (%s)", error.code)
            raise EnrollError(502, "enrollment_failed") from None
        if info.get("modality") != modality:
            raise EnrollError(400, "wrong_ticket_type")
        return info

    def _save(self, info: dict, modality: str, model: str, dim: int, vectors: np.ndarray, quality: dict) -> None:
        member_id = info.get("member_id")
        owner_id = info["owner_id"]
        aad = associated_data(owner_id, member_id, modality, model, dim)
        blob = self.cipher.encrypt(vectors, aad)
        try:
            self.rpc.call("save_template", {
                "owner_id": owner_id, "member_id": member_id, "is_wearer": member_id is None,
                "modality": modality, "model": model, "dim": dim,
                "embedding_enc": bytea_hex(blob), "quality": quality,
            })
        except SupabaseRpcError as error:
            if error.code == "consent_required":
                raise EnrollError(403, "consent_required") from None
            log.warning("save_template failed (%s)", error.code)
            raise EnrollError(502, "enrollment_failed") from None
        if self.s.owner_id and owner_id != self.s.owner_id:
            log.warning("Template saved for another owner than OWNER_ID: not loaded by this server")
        self._on_saved()

    # ------------------------------------------------------------------ face
    def enroll_face(self, ticket: str, photos: list[bytes]) -> dict:
        from app.recognizers.vision_adapter import vision_settings
        from vision_core.recognition.enrollment import decode_image, enroll_images

        if not TICKET_RE.match(ticket):
            raise EnrollError(400, "invalid_or_expired_ticket")
        cfg = vision_settings(self.s)
        with self._busy:
            analyzer = self._face_analyzer()
            images = [(f"photo_{i + 1}", decode_image(data)) for i, data in enumerate(photos)]
            result = enroll_images(analyzer, images, cfg)
            report = [{"index": i, "ok": r["ok"], "reasons": [reason_code(x) for x in r["reasons"]]}
                      for i, r in enumerate(result.reports)]
            if result.accepted < cfg.min_enroll_photos:
                # Ticket untouched: the guest retakes the rejected photos.
                raise EnrollError(422, "not_enough_good_photos", accepted=result.accepted,
                                  required=cfg.min_enroll_photos, photos=report)
            info = self._validate(ticket, "face")
            vectors = np.stack(result.embeddings).astype(np.float32)
            self._save(info, "face", analyzer.model_name, FACE_DIM, vectors,
                       {"accepted": result.accepted, "submitted": len(photos)})
        log.info("Face enrollment saved (%d photo(s))", result.accepted)
        return {"ok": True, "accepted": result.accepted, "photos": report}

    # ------------------------------------------------------------------ voice
    def enroll_voice(self, ticket: str, audio: bytes) -> dict:
        from voice import EnrollmentError, enroll
        from voice.embedder import MODEL_NAME

        if not TICKET_RE.match(ticket):
            raise EnrollError(400, "invalid_or_expired_ticket")
        with self._busy:
            samples = decode_audio(audio)
            try:
                embedding = enroll(samples)
            except EnrollmentError as error:
                raise EnrollError(422, "voice_rejected", reason=error.reason) from None
            info = self._validate(ticket, "voice")
            self._save(info, "voice", MODEL_NAME, VOICE_DIM, embedding.reshape(1, -1),
                       {"duration_s": round(len(samples) / 16000, 1)})
        log.info("Voice enrollment saved (%s)", "wearer" if info.get("member_id") is None else "member")
        return {"ok": True}


def decode_audio(data: bytes) -> np.ndarray:
    """Any browser recording (webm/opus, mp4/aac, ogg, wav) -> 16 kHz mono float32, in memory."""
    import av

    try:
        resampler = av.AudioResampler(format="flt", layout="mono", rate=16000)
        parts = []
        with av.open(io.BytesIO(data)) as container:
            for frame in container.decode(audio=0):
                parts += [f.to_ndarray().reshape(-1) for f in resampler.resample(frame)]
            parts += [f.to_ndarray().reshape(-1) for f in resampler.resample(None)]
    except Exception:  # noqa: BLE001 (corrupt / unsupported upload)
        raise EnrollError(422, "voice_rejected", reason="invalid_audio") from None
    if not parts:
        raise EnrollError(422, "voice_rejected", reason="invalid_audio")
    return np.concatenate(parts).astype(np.float32)


# ---------------------------------------------------------------------- HTTP
async def _read_limited(upload: UploadFile, max_mb: float) -> bytes:
    limit = int(max_mb * 1024 * 1024)
    data = await upload.read(limit + 1)
    if len(data) > limit:
        raise EnrollError(413, "file_too_large")
    return data


def _service(request: Request) -> EnrollmentService:
    service = getattr(request.app.state, "enrollment", None)
    if service is None:
        raise HTTPException(status_code=503, detail="enrollment_disabled")
    return service


@router.post("/face")
async def enroll_face(request: Request, ticket: str = Form(...), photos: list[UploadFile] = Form(...)):
    service = _service(request)
    try:
        if not 1 <= len(photos) <= service.s.enroll_max_photos:
            raise EnrollError(400, "invalid_photo_count")
        data = [await _read_limited(p, service.s.enroll_max_photo_mb) for p in photos]
        result = await asyncio.to_thread(service.enroll_face, ticket, data)
    except EnrollError as error:
        return JSONResponse(error.body, status_code=error.status)
    return result


@router.post("/voice")
async def enroll_voice(request: Request, ticket: str = Form(...), audio: UploadFile = Form(...)):
    service = _service(request)
    try:
        data = await _read_limited(audio, service.s.enroll_max_audio_mb)
        result = await asyncio.to_thread(service.enroll_voice, ticket, data)
    except EnrollError as error:
        return JSONResponse(error.body, status_code=error.status)
    return result
