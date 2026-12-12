"""Listen to the AI WebSocket and count message types (dev diagnostic).

    .venv\\Scripts\\python scripts\\ws_probe.py                       # ws://localhost:8000/ai/ws, 15 s
    .venv\\Scripts\\python scripts\\ws_probe.py ws://localhost:5173/ai/ws 20   # through the Vite proxy

Prints one line per second with the counts, then the face/voice events (person_id +
confidence: they are opaque ids, no names). Nothing is written to disk.
"""
from __future__ import annotations

import asyncio
import json
import sys
import time
from collections import Counter

import websockets


async def main(url: str, seconds: float) -> int:
    print(f"Connecting to {url} ...")
    try:
        ws = await asyncio.wait_for(websockets.connect(url, open_timeout=5), 6)
    except Exception as exc:  # noqa: BLE001
        print(f"FAIL connect: {type(exc).__name__}: {exc}")
        print("  -> is the AI service running? (python -m app.main)")
        return 1
    print("Connected.")
    total: Counter[str] = Counter()
    sec: Counter[str] = Counter()
    max_tracks = 0
    start = tick = time.time()
    async with ws:
        while time.time() - start < seconds:
            try:
                raw = await asyncio.wait_for(ws.recv(), timeout=0.25)
                data = json.loads(raw)
                for item in data if isinstance(data, list) else [data]:
                    kind = item.get("type", "?")
                    total[kind] += 1
                    sec[kind] += 1
                    if kind == "tracks":
                        max_tracks = max(max_tracks, len(item.get("tracks", [])))
                    elif kind in ("face", "voice"):
                        print(f"  EVENT {kind}: person_id={item.get('person_id')} "
                              f"confidence={item.get('confidence')}")
            except asyncio.TimeoutError:
                pass
            if time.time() - tick >= 1:
                print(f"  {int(time.time() - start):>3}s  " + (", ".join(f"{k}={v}" for k, v in sec.items()) or "nothing"))
                sec.clear()
                tick = time.time()
    print(f"Total in {seconds:.0f} s: {dict(total)}; max faces in one tracks message: {max_tracks}")
    if not total:
        print("No message: no face processed (stream not live, or face worker off).")
    return 0


if __name__ == "__main__":
    target = sys.argv[1] if len(sys.argv) > 1 else "ws://localhost:8000/ai/ws"
    duration = float(sys.argv[2]) if len(sys.argv) > 2 else 15.0
    raise SystemExit(asyncio.run(main(target, duration)))
