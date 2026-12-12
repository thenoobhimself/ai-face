"""Minimal server-side Supabase RPC client (PostgREST), service role only.

The service key bypasses RLS: it lives in ai-service/.env on the server, never in the web
app, never logged. Request and response bodies (tickets, ciphertext) are never logged:
errors carry the backend's stable code only (API.md: custom errors are the message).
"""
from __future__ import annotations

from typing import Any

import httpx


class SupabaseRpcError(Exception):
    def __init__(self, code: str, status: int):
        super().__init__(code)
        self.code = code
        self.status = status


class SupabaseRpc:
    def __init__(self, url: str, service_key: str, timeout: float = 15.0):
        if not url or not service_key:
            raise ValueError("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required")
        self._client = httpx.Client(
            base_url=url.rstrip("/") + "/rest/v1/rpc/",
            headers={"apikey": service_key, "Authorization": f"Bearer {service_key}",
                     "Content-Type": "application/json"},
            timeout=timeout,
        )

    def call(self, name: str, params: dict[str, Any] | None = None) -> Any:
        try:
            response = self._client.post(name, json=params or {})
        except httpx.HTTPError as error:
            raise SupabaseRpcError(f"network_{type(error).__name__}", 0) from None
        if response.status_code >= 400:
            try:
                body = response.json()
                code = str(body.get("message") or body.get("code") or "error")
            except ValueError:
                code = "error"
            raise SupabaseRpcError(code[:80], response.status_code)
        return response.json() if response.content else None

    def close(self) -> None:
        self._client.close()
