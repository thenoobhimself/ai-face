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
  python scripts/enroll_local.py --list-mics            # pick a microphone: --mic-device 1 / "Realtek"
  # Voice from the LIVE camera stream (VIDEO_SOURCE, e.g. the Osmo): same microphone as at
  # recognition time, so the best match. Start the live in DJI Mimo first.
  python scripts/enroll_local.py --wearer --stream-voice 20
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


READ_TEXT = (
    "Bonjour, je m'appelle ... et je teste FACEConnect. Aujourd'hui il fait beau, je suis venu "
    "avec des amis et nous allons faire une petite démonstration. Je compte jusqu'à dix : un, "
    "deux, trois, quatre, cinq, six, sept, huit, neuf, dix. Merci et à bientôt."
)

VOICE_HINTS = {
    "too_short": "not enough speech: talk continuously (read the text), or record longer",
    "too_noisy": "too much background noise: quieter room, closer to the microphone",
    "clipping": "too loud / saturated: move a bit away from the microphone",
    "several_speakers": "several voices heard: only ONE person may speak",
    "invalid_audio": "no usable audio (wrong microphone? muted?)",
}


def list_mics() -> None:
    import sounddevice as sd

    default_in = sd.default.device[0]
    for index, dev in enumerate(sd.query_devices()):
        if dev["max_input_channels"] > 0:
            mark = "*" if index == default_in else " "
            print(f" {mark} {index:3d}  {dev['name']}  ({int(dev['default_samplerate'])} Hz)")
    print("(* = default) Use --mic-device INDEX or a part of the name.")


def resample(audio, rate_in: int, rate_out: int):
    import numpy as np

    if rate_in == rate_out:
        return audio.astype(np.float32)
    n_out = int(len(audio) * rate_out / rate_in)
    return np.interp(np.linspace(0, len(audio), n_out, endpoint=False),
                     np.arange(len(audio)), audio).astype(np.float32)


def countdown(seconds: float, label: str) -> None:
    start = time.time()
    while (left := seconds - (time.time() - start)) > 0:
        print(f"  {label}... {left:4.1f} s left ", end="\r")
        time.sleep(0.2)
    print(" " * 60, end="\r")


def record_mic(seconds: float, device) -> "object":
    import sounddevice as sd
    from voice import SAMPLE_RATE

    if device is not None and str(device).isdigit():
        device = int(device)
    info = sd.query_devices(device, "input")
    rate = int(info["default_samplerate"])  # native rate always works (16 kHz often does not)
    print(f"Microphone: {info['name']}")
    print("Read this text aloud, normally, alone, in a quiet room (keep talking until the end):\n")
    print(f"  \"{READ_TEXT}\"\n")
    for second in (3, 2, 1):
        print(f"  start in {second}...", end="\r")
        time.sleep(1)
    print("  >>> SPEAK NOW                ")
    audio = sd.rec(int(seconds * rate), samplerate=rate, channels=1, dtype="float32", device=device)
    countdown(seconds, "recording")
    sd.wait()
    return resample(audio.reshape(-1), rate, SAMPLE_RATE)


def record_stream(seconds: float, settings) -> "object":
    """Audio of the live camera stream (VIDEO_SOURCE): same microphone as at recognition."""
    import av
    import numpy as np
    from voice import SAMPLE_RATE

    source = settings.video_source
    print(f"Opening the camera stream ({source.split('://', 1)[0]}) ...")
    try:
        container = av.open(source, format=settings.video_format or None, timeout=(10.0, 5.0),
                            options={"rtsp_transport": settings.rtsp_transport} if source.startswith("rtsp") else {})
    except Exception as exc:  # noqa: BLE001
        sys.exit(f"Stream not readable ({type(exc).__name__}). Is the live started in DJI Mimo?")
    try:
        if not container.streams.audio:
            sys.exit("The camera stream has NO audio track: enable the microphone in DJI Mimo.")
        resampler = av.AudioResampler(format="flt", layout="mono", rate=SAMPLE_RATE)
        need = int(seconds * SAMPLE_RATE)
        parts, total = [], 0
        print("Wearer: talk now, continuously (read the text below). Others: stay quiet.\n")
        print(f"  \"{READ_TEXT}\"\n")
        for frame in container.decode(container.streams.audio[0]):
            for out in resampler.resample(frame):
                data = out.to_ndarray().reshape(-1)
                parts.append(data)
                total += len(data)
            print(f"  recording from the stream... {total / SAMPLE_RATE:4.1f} / {seconds:.0f} s ", end="\r")
            if total >= need:
                break
        print()
    finally:
        container.close()
    return np.concatenate(parts)[:need].astype(np.float32)


def load_voice(args, settings) -> "object":
    if args.record_voice:
        return record_mic(args.record_voice, args.mic_device)
    if args.stream_voice:
        return record_stream(args.stream_voice, settings)
    from voice.audio_io import load_audio

    return load_audio(args.voice)


def enroll_voice(args, settings) -> "object":
    import numpy as np
    from voice import EnrollmentError, enroll

    audio = load_voice(args, settings)
    level = 10 * np.log10(max(float(np.mean(audio.astype(np.float64) ** 2)), 1e-9))
    print(f"Audio: {len(audio) / 16000:.1f} s, level {level:.0f} dBFS"
          + ("  (very low: wrong or muted microphone?)" if level < -55 else ""))
    try:
        return enroll(audio)
    except EnrollmentError as error:
        hint = VOICE_HINTS.get(error.reason, "")
        sys.exit(f"Voice: rejected ({error}). {hint}. Nothing saved.")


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
    voice.add_argument("--record-voice", type=float, metavar="SECONDS", help="record from the PC microphone")
    voice.add_argument("--stream-voice", type=float, metavar="SECONDS",
                       help="record from the live camera stream (VIDEO_SOURCE): best for the wearer")
    parser.add_argument("--mic-device", help="microphone index or part of its name (see --list-mics)")
    parser.add_argument("--list-mics", action="store_true")
    parser.add_argument("--list", action="store_true")
    parser.add_argument("--remove", metavar="PERSON_ID")
    args = parser.parse_args()

    settings = get_settings()
    circle = LocalJsonProvider(settings.circle_path)

    if args.list_mics:
        list_mics()
        return
    if args.list:
        print(json.dumps({"file": str(settings.circle_path), **circle.summary(),
                          "person_ids": sorted(circle._read()["people"])}, indent=2))
        return
    if args.remove:
        circle.remove(args.remove)
        print(f"Removed {args.remove}")
        return
    has_voice = bool(args.voice or args.record_voice or args.stream_voice)
    if args.wearer:
        if not has_voice:
            parser.error("--wearer needs --voice, --record-voice or --stream-voice")
        circle.save_wearer_voice(enroll_voice(args, settings))
        print("Wearer voice saved")
        return
    if not args.person_id or not (args.photos or args.webcam_photos or has_voice):
        parser.error("give --person-id with --photos/--webcam-photos and/or --voice/--record-voice/--stream-voice")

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
        circle.save_voice(args.person_id, enroll_voice(args, settings))
        print(f"Voice: saved for {args.person_id}")


if __name__ == "__main__":
    main()
