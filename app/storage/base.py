"""Storage interface. The AI service never cares WHERE embeddings live."""
from __future__ import annotations

from typing import Protocol

import numpy as np

from app.recognition.gallery import Identity


class GalleryStore(Protocol):
    def load_identities(self, owner_user_id: str) -> list[Identity]:
        """Only people in this owner's circle whose consent is currently granted."""
        ...

    def save_embeddings(self, owner_user_id: str, person_id: str, embeddings: list[np.ndarray],
                        name: str = "", relationship: str = "") -> None: ...

    def delete_person(self, owner_user_id: str, person_id: str) -> None: ...


def build_store(cfg, model_name: str) -> GalleryStore:
    if cfg.store == "supabase":
        from app.storage.supabase_store import SupabaseStore
        return SupabaseStore(cfg.supabase_url, cfg.supabase_service_key, model_name)
    from app.storage.local_store import LocalJsonStore
    return LocalJsonStore(cfg.local_store_path, model_name)
