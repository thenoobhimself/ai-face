"""Authenticated encryption of biometric templates (AES-256-GCM), in memory only.

Envelope stored in biometric_templates.embedding_enc (bytea):

    b"FC1" | key_id (1 byte) | nonce (12 bytes) | ciphertext + GCM tag (16 bytes)

- Plaintext: little-endian float32 vectors of `dim` values (face: one 512-d vector per
  accepted photo, voice: one 192-d vector).
- Associated data binds the ciphertext to its row (owner, member or "wearer", modality,
  model, dim): a ciphertext copied onto another member's row fails to decrypt.
- Key: EMBEDDING_KEY (32 bytes, base64) in ai-service/.env, never in Supabase, never logged.
  key_id allows a later rotation (EMBEDDING_KEY_ID).
"""
from __future__ import annotations

import base64
import os

import numpy as np
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

MAGIC = b"FC1"
NONCE = 12


class TemplateCryptoError(Exception):
    """Wrong key, tampered bytes or a row it does not belong to (message has no data)."""


def load_key(text: str) -> bytes:
    try:
        key = base64.b64decode(text, validate=True)
    except ValueError as error:
        raise ValueError("EMBEDDING_KEY must be base64") from error
    if len(key) != 32:
        raise ValueError("EMBEDDING_KEY must decode to 32 bytes (AES-256)")
    return key


def associated_data(owner_id: str, member_id: str | None, modality: str, model: str, dim: int) -> bytes:
    return f"faceconnect|{owner_id}|{member_id or 'wearer'}|{modality}|{model}|{dim}".encode()


class TemplateCipher:
    def __init__(self, key: bytes, key_id: int = 1):
        if not 0 <= key_id <= 255:
            raise ValueError("EMBEDDING_KEY_ID must be 0..255")
        self._aead = AESGCM(key)
        self._key_id = key_id

    def encrypt(self, vectors: np.ndarray, aad: bytes) -> bytes:
        plain = np.ascontiguousarray(vectors, dtype="<f4").tobytes()
        nonce = os.urandom(NONCE)
        return MAGIC + bytes([self._key_id]) + nonce + self._aead.encrypt(nonce, plain, aad)

    def decrypt(self, blob: bytes, aad: bytes, dim: int) -> np.ndarray:
        """-> (n, dim) float32."""
        if len(blob) < len(MAGIC) + 1 + NONCE + 16 or not blob.startswith(MAGIC):
            raise TemplateCryptoError("not a FACEConnect template envelope")
        if blob[3] != self._key_id:
            raise TemplateCryptoError("encrypted with another key id")
        nonce = blob[4 : 4 + NONCE]
        try:
            plain = self._aead.decrypt(nonce, blob[4 + NONCE :], aad)
        except Exception:  # InvalidTag: wrong key, tampered, or wrong row
            raise TemplateCryptoError("decryption failed") from None
        vectors = np.frombuffer(plain, dtype="<f4")
        if dim <= 0 or vectors.size == 0 or vectors.size % dim:
            raise TemplateCryptoError("unexpected plaintext size")
        return vectors.reshape(-1, dim).copy()


def bytea_hex(blob: bytes) -> str:
    """PostgREST bytea input (API.md): "\\x" + hex."""
    return "\\x" + blob.hex()


def from_bytea(value: str) -> bytes:
    if not isinstance(value, str) or not value.startswith("\\x"):
        raise TemplateCryptoError("unexpected bytea encoding")
    return bytes.fromhex(value[2:])
