"""Choose the match threshold from YOUR data instead of guessing.

Folder layout (team members + volunteers who agreed, delete afterwards):
    calib/
      alice/enroll/*.jpg   <- phone selfies, like real enrollment
      alice/probe/*.jpg    <- frames captured from the REAL wearable camera
      bob/enroll/...  bob/probe/...
At least 4 people, ~5 enroll + ~15 probe images each. Probes should include
bad angles, walking, indoor/outdoor light: the conditions of the demo.

For every probe we compute what the live system computes: its best score
against each person's enrollment photos ("max" rule). Then:
  genuine score  = probe vs its own person   (should be HIGH)
  impostor score = probe vs everyone else    (should be LOW)
The threshold goes in the gap between the two distributions.

Usage: python scripts/calibrate.py calib [--out calibration.png]
"""
from __future__ import annotations

import argparse
import glob
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from vision_core.config import settings  # noqa: E402
from vision_core.recognition.enrollment import decode_image  # noqa: E402
from vision_core.vision.analyzer import InsightFaceAnalyzer  # noqa: E402


def embed_folder(analyzer, folder: str) -> np.ndarray:
    embs = []
    for path in sorted(glob.glob(os.path.join(folder, "*"))):
        with open(path, "rb") as f:
            img = decode_image(f.read())
        if img is None:
            continue
        faces = analyzer.detect(img)
        if not faces:
            print(f"  no face: {path}")
            continue
        face = max(faces, key=lambda x: x.min_side)  # largest face = the subject
        embs.append(analyzer.embed(img, face))
    return np.stack(embs) if embs else np.zeros((0, 512), np.float32)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("root")
    ap.add_argument("--out", default="calibration.png")
    args = ap.parse_args()

    analyzer = InsightFaceAnalyzer(settings.model_pack, settings.det_size, settings.det_threshold, settings.use_gpu)
    people = {}
    for person in sorted(os.listdir(args.root)):
        e = embed_folder(analyzer, os.path.join(args.root, person, "enroll"))
        p = embed_folder(analyzer, os.path.join(args.root, person, "probe"))
        if len(e) and len(p):
            people[person] = (e, p)
            print(f"{person}: {len(e)} enroll, {len(p)} probe")
    if len(people) < 2:
        sys.exit("Need at least 2 people with enroll/ and probe/ images.")

    genuine, impostor, margins = [], [], []
    for name, (_, probes) in people.items():
        for probe in probes:
            scores = {other: float((enr @ probe).max()) for other, (enr, _) in people.items()}
            genuine.append(scores[name])
            others = [s for o, s in scores.items() if o != name]
            impostor.extend(others)
            margins.append(scores[name] - max(others))
    genuine, impostor = np.array(genuine), np.array(impostor)

    print(f"\nGenuine  : n={len(genuine)} mean={genuine.mean():.3f} min={genuine.min():.3f} p5={np.percentile(genuine, 5):.3f}")
    print(f"Impostor : n={len(impostor)} mean={impostor.mean():.3f} max={impostor.max():.3f} p99={np.percentile(impostor, 99):.3f}")
    print(f"Margin (own - best other): p5={np.percentile(margins, 5):.3f}\n")
    print(" thr   FAR(wrong name)  FRR(missed)")
    best = None
    for thr in np.arange(0.20, 0.71, 0.025):
        far = float((impostor >= thr).mean())
        frr = float((genuine < thr).mean())
        print(f"{thr:.3f}   {far:8.4f}       {frr:8.4f}")
        if best is None and far == 0.0:
            best = thr
    if best is not None:
        print(f"\nLowest threshold with zero false matches on this data: {best:.3f}")
        print(f"Suggested FC_MATCH_THRESHOLD = {best + 0.03:.3f} (small safety margin)")
        print("With more people in the test set, re-run: impostor max usually rises.")

    try:
        import matplotlib
        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
        plt.figure(figsize=(8, 4))
        plt.hist(impostor, bins=50, alpha=0.6, density=True, label="impostor (different people)")
        plt.hist(genuine, bins=50, alpha=0.6, density=True, label="genuine (same person)")
        if best is not None:
            plt.axvline(best + 0.03, color="k", ls="--", label="suggested threshold")
        plt.xlabel("cosine similarity")
        plt.legend()
        plt.tight_layout()
        plt.savefig(args.out)
        print(f"Histogram saved to {args.out}")
    except ImportError:
        print("(pip install matplotlib for the histogram)")


if __name__ == "__main__":
    main()
