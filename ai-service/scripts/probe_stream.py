"""Check that the camera stream is readable from this machine (dev diagnostic).

    .venv\\Scripts\\python scripts\\probe_stream.py              # VIDEO_SOURCE from .env
    .venv\\Scripts\\python scripts\\probe_stream.py rtmp://...   # another URL

Prints codecs, resolution, frame rate, whether there is audio, then decodes for 5 s.
Nothing is written to disk.
"""
from __future__ import annotations

import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import av  # noqa: E402

from app.config import get_settings  # noqa: E402


def main() -> int:
    s = get_settings()
    source = sys.argv[1] if len(sys.argv) > 1 else s.video_source
    options = {"rtsp_transport": s.rtsp_transport} if source.startswith("rtsp") else {}
    print(f"Opening {source.split('?')[0]} ...")  # never print query credentials
    t0 = time.time()
    try:
        c = av.open(source, format=s.video_format or None, options=options, timeout=(10.0, 5.0))
    except Exception as exc:  # noqa: BLE001
        print(f"FAIL open: {type(exc).__name__}: {exc}")
        print("  -> is the camera live? (https://faceview.duckdns.org shows the video?)")
        return 1
    print(f"Opened in {time.time() - t0:.1f} s")
    v = c.streams.video[0] if c.streams.video else None
    a = c.streams.audio[0] if c.streams.audio else None
    if v:
        print(f"video: {v.codec_context.name} {v.codec_context.width}x{v.codec_context.height} "
              f"~{float(v.average_rate or v.guessed_rate or 0):.0f} fps")
    else:
        print("video: NONE")
    if a:
        print(f"audio: {a.codec_context.name} {a.codec_context.sample_rate} Hz {a.codec_context.channels} ch")
    else:
        print("audio: NONE (voice recognition will not work)")
    nv = na = 0
    t0 = time.time()
    try:
        for packet in c.demux(*[st for st in (v, a) if st]):
            for frame in packet.decode():
                if isinstance(frame, av.VideoFrame):
                    nv += 1
                else:
                    na += 1
            if time.time() - t0 > 5:
                break
    finally:
        c.close()
    dt = time.time() - t0
    print(f"decoded in {dt:.1f} s: {nv} video frames ({nv / dt:.1f} fps), {na} audio frames")
    print("OK" if nv else "FAIL: no video frame decoded")
    return 0 if nv else 1


if __name__ == "__main__":
    raise SystemExit(main())
