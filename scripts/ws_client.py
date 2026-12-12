"""Minimal WebSocket client: prints announcements (what the app will speak).

Usage:
  python scripts/ws_client.py                         # localhost, key read from .env
  python scripts/ws_client.py ws://192.168.1.25:8000  # another machine, key read from .env
"""
import asyncio
import json
import os
import sys

import websockets  # installed with uvicorn[standard]

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from app.config import settings  # noqa: E402

base = sys.argv[1] if len(sys.argv) > 1 else "ws://localhost:8000"
URL = base if "token=" in base else f"{base.rstrip('/')}/ws/events?token={settings.api_key}"


async def main():
    async with websockets.connect(URL) as ws:
        print("connected")
        async for msg in ws:
            e = json.loads(msg)
            if e["type"] == "recognition":
                print(f"[{e['timestamp']:.2f}] {e['name']}  conf={e['confidence']}  bbox={e['bbox']}")


asyncio.run(main())
