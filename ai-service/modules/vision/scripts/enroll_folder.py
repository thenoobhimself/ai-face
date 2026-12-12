"""Enroll one person from photos on disk into the configured store (dev tool).

Usage:
  python scripts/enroll_folder.py --person-id sami --name Sami --relationship friend photos/sami/*.jpg
"""
from __future__ import annotations

import argparse
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from vision_core.config import settings  # noqa: E402
from vision_core.recognition.enrollment import decode_image, enroll_images  # noqa: E402
from local_store import LocalJsonStore  # noqa: E402  (dev-only JSON store, replaces app.storage)
from vision_core.vision.analyzer import InsightFaceAnalyzer  # noqa: E402


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--person-id", required=True)
    ap.add_argument("--name", required=True)
    ap.add_argument("--relationship", default="")
    ap.add_argument("--owner", default=settings.owner_user_id)
    ap.add_argument("photos", nargs="+")
    args = ap.parse_args()

    analyzer = InsightFaceAnalyzer(settings.model_pack, settings.det_size, settings.det_threshold, settings.use_gpu)
    images = []
    for p in args.photos:
        with open(p, "rb") as f:
            images.append((os.path.basename(p), decode_image(f.read())))
    result = enroll_images(analyzer, images, settings)
    print(json.dumps(result.reports, indent=2))
    if result.accepted < settings.min_enroll_photos:
        sys.exit(f"Only {result.accepted} good photos (need {settings.min_enroll_photos}). Nothing saved.")
    LocalJsonStore(settings.local_store_path, analyzer.model_name).save_embeddings(
        args.owner, args.person_id, result.embeddings, args.name, args.relationship)
    print(f"Saved {result.accepted} embeddings for {args.name}.")


if __name__ == "__main__":
    main()
