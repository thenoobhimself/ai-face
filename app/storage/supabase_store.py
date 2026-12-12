"""Supabase (Postgres + pgvector) store. Matches sql/schema.sql.

Division of work:
  * the main app backend creates the `circle_members` row when the invited
    person accepts the invitation and gives consent (name, relationship);
  * this AI service only reads that row and writes/deletes `face_embeddings`.

Uses the service-role key, which bypasses Row Level Security: keep it on the
server, never in the mobile/web app.
"""
from __future__ import annotations

import json

import numpy as np

from app.recognition.gallery import Identity


class SupabaseStore:
    def __init__(self, url: str, service_key: str, model_name: str):
        from supabase import create_client

        if not url or not service_key:
            raise ValueError("FC_SUPABASE_URL and FC_SUPABASE_SERVICE_KEY are required")
        self.sb = create_client(url, service_key)
        self.model_name = model_name

    @staticmethod
    def _parse_vector(v) -> list[float]:
        # PostgREST returns pgvector columns as a string like "[0.1,0.2,...]".
        return json.loads(v) if isinstance(v, str) else v

    def load_identities(self, owner_user_id: str) -> list[Identity]:
        members = (self.sb.table("circle_members")
                   .select("id,display_name,relationship")
                   .eq("owner_id", owner_user_id)
                   .eq("consent_status", "granted")
                   .execute().data)
        if not members:
            return []
        rows = (self.sb.table("face_embeddings")
                .select("member_id,embedding")
                .in_("member_id", [m["id"] for m in members])
                .eq("model_name", self.model_name)
                .execute().data)  # small circles: far below PostgREST's 1000-row page
        by_member: dict[str, list] = {}
        for r in rows:
            by_member.setdefault(r["member_id"], []).append(self._parse_vector(r["embedding"]))
        return [
            Identity(m["id"], m["display_name"], m.get("relationship") or "",
                     np.asarray(by_member[m["id"]], dtype=np.float32))
            for m in members if m["id"] in by_member
        ]

    def save_embeddings(self, owner_user_id, person_id, embeddings, name="", relationship=""):
        member = (self.sb.table("circle_members").select("id,consent_status")
                  .eq("id", person_id).eq("owner_id", owner_user_id).execute().data)
        if not member or member[0]["consent_status"] != "granted":
            raise PermissionError("No granted consent for this person in this circle")
        # Replace any previous enrollment for this model.
        self.sb.table("face_embeddings").delete().eq("member_id", person_id).eq("model_name", self.model_name).execute()
        self.sb.table("face_embeddings").insert([
            {"member_id": person_id, "model_name": self.model_name,
             "embedding": json.dumps(np.asarray(e, dtype=float).round(6).tolist())}
            for e in embeddings
        ]).execute()

    def delete_person(self, owner_user_id, person_id):
        self.sb.table("face_embeddings").delete().eq("member_id", person_id).execute()
