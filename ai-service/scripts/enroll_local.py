"""Enroll people into the local circle file (data/circle.json) used by the AI service.

person_id = the id of the person in the web app's circle (mock demo account for now:
p_demo_sami, p_demo_lina, p_demo_karim; rename them in the app's Circle screen).

  # Face from photo files (3-5 photos, folders and wildcards accepted)
  python scripts/enroll_local.py --person-id p_demo_sami --photos photos/sami
  # Face from the webcam (5 shots, nothing written to disk)
  python scripts/enroll_local.py --person-id p_demo_sami --webcam-photos 5
  # Voice from a file (10-20 s of ONE person speaking; .wav/.m4a/.mp4/.ogg) or the microphone
  python scripts/enroll_local.py --person-id p_demo_sami --voice sami.m4a
  python scripts/enroll_local.py --person-id p_demo_sami --record-voice 15
  # The wearer's own voice (never announced: stops the app from naming you)
  python scripts/enroll_local.py --wearer --record-voice 15
  # Inspect / remove
  python scripts/enroll_local.py --list
  python scripts/enroll_local.py --remove p_demo_sami

The running service picks up changes within a few seconds (no restart).
Privacy: photos and recordings stay in memory; only embeddings are saved, in a git-ignored file.
"""
from __future__ import annotations

import argparse
import glob
import json
import os
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.circle import LocalJsonProvider  # noqa: E402
from app.config import get_settings  # noqa: E402

IMAGE_EXT = {".jpg", ".jpeg", ".png", ".webp", ".bmp", ".heic"}


def expand(patterns: list[str]) -> list[str]:
    """PowerShell does not expand wildcards: do it here (files, folders, globs)."""
    files: list[str] = []
    for pattern in patterns:
        if os.path.isdir(pattern):
            files += sorted(str(p) for p in Path(pattern).iterdir() if p.suffix.lower() in IMAGE_EXT)
        elif matches := sorted(glob.glob(pattern)):
            files += matches
        else:
            sys.exit(f"No photo found for {pattern}")
    return files


def webcam_photos(count: int, device: int) -> list[tuple[str, object]]:
    import cv2

    # DirectShow on Windows: the default backend (MSMF) refuses some laptop webcams.
    cap = cv2.VideoCapture(device, cv2.CAP_DSHOW if sys.platform == "win32" else cv2.CAP_ANY)
    if not cap.isOpened():
        sys.exit("Webcam not available (closed by another app?)")
    cap.set(cv2.CAP_PROP_FRAME_WIDTH, 1280)
    cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 720)
    for _ in range(10):  # let exposure settle
        cap.read()
    shots = []
    print("Look at the camera. Move your head slightly between shots (front, a bit left/right/up).")
    for i in range(count):
        for second in (3, 2, 1):
            print(f"  photo {i + 1}/{count} in {second}...", end="\r")
            time.sleep(1)
        ok, frame = cap.read()
        if ok:
            shots.append((f"webcam_{i + 1}", frame))
            print(f"  photo {i + 1}/{count} taken      ")
    cap.release()
    return shots


def enroll_face(settings, circle: LocalJsonProvider, person_id: str, images) -> None:
    from app.recognizers.vision_adapter import build_analyzer, vision_settings
    from vision_core.recognition.enrollment import enroll_images

    cfg = vision_settings(settings)
    analyzer = build_analyzer(settings)
    result = enroll_images(analyzer, images, cfg)
    for report in result.reports:  # quality reasons only (no embeddings, no scores of others)
        status = "OK " if report["ok"] else "BAD"
        print(f"  [{status}] {report['file']}: {', '.join(report['reasons']) or 'good'}")
    if result.accepted < cfg.min_enroll_photos:
        sys.exit(f"Face: only {result.accepted} good photo(s), {cfg.min_enroll_photos} needed. Nothing saved.")
    circle.save_face(person_id, result.embeddings, analyzer.model_name)
    print(f"Face: saved {result.accepted} embeddings for {person_id}")


def load_voice(args) -> "object":
    from voice import SAMPLE_RATE

    if args.record_voice:
        import sounddevice as sd

        print(f"Recording {args.record_voice} s: speak normally, alone, in a quiet room...")
        audio = sd.rec(int(args.record_voice * SAMPLE_RATE), samplerate=SAMPLE_RATE, channels=1, dtype="float32")
        sd.wait()
        return audio.reshape(-1)
    from voice.audio_io import load_audio

    return load_audio(args.voice)


def enroll_voice(args) -> "object":
    from voice import EnrollmentError, enroll

    try:
        return enroll(load_voice(args))
    except EnrollmentError as error:
        sys.exit(f"Voice: rejected ({error.reason}: {error}). Nothing saved.")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    who = parser.add_mutually_exclusive_group()
    who.add_argument("--person-id", help="id of the person in the app's circle")
    who.add_argument("--wearer", action="store_true", help="enroll the camera wearer's voice")
    parser.add_argument("--photos", nargs="+", help="photo files, folders or wildcards")
    parser.add_argument("--webcam-photos", type=int, metavar="N", help="take N photos with the webcam")
    parser.add_argument("--webcam-device", type=int, default=0)
    voice = parser.add_mutually_exclusive_group()
    voice.add_argument("--voice", help="audio/video file of the person speaking 10-20 s")
    voice.add_argument("--record-voice", type=float, metavar="SECONDS", help="record from the microphone")
    parser.add_argument("--list", action="store_true")
    parser.add_argument("--remove", metavar="PERSON_ID")
    args = parser.parse_args()

    settings = get_settings()
    circle = LocalJsonProvider(settings.circle_path)

    if args.list:
        print(json.dumps({"file": str(settings.circle_path), **circle.summary(),
                          "person_ids": sorted(circle._read()["people"])}, indent=2))
        return
    if args.remove:
        circle.remove(args.remove)
        print(f"Removed {args.remove}")
        return
    has_voice = bool(args.voice or args.record_voice)
    if args.wearer:
        if not has_voice:
            parser.error("--wearer needs --voice or --record-voice")
        circle.save_wearer_voice(enroll_voice(args))
        print("Wearer voice saved")
        return
    if not args.person_id or not (args.photos or args.webcam_photos or has_voice):
        parser.error("give --person-id with --photos/--webcam-photos and/or --voice/--record-voice")

    if args.photos or args.webcam_photos:
        if args.photos:
            from vision_core.recognition.enrollment import decode_image

            images = []
            for path in expand(args.photos):
                with open(path, "rb") as file:
                    images.append((os.path.basename(path), decode_image(file.read())))
        else:
            images = webcam_photos(args.webcam_photos, args.webcam_device)
        enroll_face(settings, circle, args.person_id, images)
    if has_voice:
        circle.save_voice(args.person_id, enroll_voice(args))
        print(f"Voice: saved for {args.person_id}")


if __name__ == "__main__":
    main()
