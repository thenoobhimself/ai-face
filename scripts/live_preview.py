"""Debug window: run the full pipeline locally and draw boxes + names.

No server, no WebSocket: the fastest way to see what the AI sees.
  python scripts/live_preview.py                      # uses FC_STREAM_URL
  python scripts/live_preview.py --source 0           # laptop webcam
  python scripts/live_preview.py --source demo.mp4    # a video file
Press q to quit. Nothing is saved.
"""
from __future__ import annotations

import argparse
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from app.config import settings  # noqa: E402
from app.recognition.gallery import Gallery  # noqa: E402
from app.recognition.pipeline import RecognitionPipeline  # noqa: E402
from app.recognition.tracker import IoUTracker  # noqa: E402
from app.storage.base import build_store  # noqa: E402
from app.vision.analyzer import InsightFaceAnalyzer  # noqa: E402
from app.vision.frame_source import LatestFrameReader  # noqa: E402

import cv2  # noqa: E402

COLORS = {"known": (0, 200, 0), "unknown": (0, 0, 230), "pending": (0, 200, 230)}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--source", default=settings.stream_url)
    args = ap.parse_args()

    analyzer = InsightFaceAnalyzer(settings.model_pack, settings.det_size, settings.det_threshold, settings.use_gpu)
    gallery = Gallery(settings.match_threshold, settings.match_margin)
    gallery.load(build_store(settings, analyzer.model_name).load_identities(settings.owner_user_id))
    print(f"Gallery: {len(gallery)} people")
    tracker = IoUTracker(settings.track_iou, settings.track_max_age_s, settings.vote_window, settings.vote_min)
    pipe = RecognitionPipeline(analyzer, gallery, tracker, settings)
    reader = LatestFrameReader(args.source).start()

    last_id = -1
    while True:
        item = reader.read()
        if item is None or item[2] == last_id:
            if cv2.waitKey(5) & 0xFF == ord("q"):
                break
            continue
        frame, ts, last_id = item
        t0 = time.time()
        tracks, events = pipe.process_frame(frame, ts)
        ms = (time.time() - t0) * 1000
        for e in events:
            if e["type"] == "recognition":
                print(f"ANNOUNCE: {e['name']} ({e['confidence']:.2f})")
        view = frame.copy()
        for t in tracks:
            x1, y1, x2, y2 = map(int, t.bbox)
            label = {"known": f"{t.name} {t.confidence:.2f}", "unknown": f"Unknown {t.confidence:.2f}"}.get(t.status, "...")
            cv2.rectangle(view, (x1, y1), (x2, y2), COLORS[t.status], 2)
            cv2.putText(view, f"#{t.track_id} {label}", (x1, max(15, y1 - 8)),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.6, COLORS[t.status], 2)
        cv2.putText(view, f"{ms:.0f} ms/frame  age {1000 * (time.time() - ts):.0f} ms", (10, 25),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.7, (255, 255, 255), 2)
        cv2.imshow("FACEConnect preview", view)
        if cv2.waitKey(1) & 0xFF == ord("q"):
            break
    reader.stop()
    cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
