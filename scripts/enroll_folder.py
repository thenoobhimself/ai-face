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
from app.config import settings  # noqa: E402
from app.recognition.enrollment import decode_image, enroll_images  # noqa: E402
from app.storage.base import build_store  # noqa: E402
from app.vision.analyzer import InsightFaceAnalyzer  # noqa: E402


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
    build_store(settings, analyzer.model_name).save_embeddings(
        args.owner, args.person_id, result.embeddings, args.name, args.relationship)
    print(f"Saved {result.accepted} embeddings for {args.name}. Call POST /gallery/reload if the service runs.")


if __name__ == "__main__":
    main()
