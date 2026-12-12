"""Download every model the AI service needs, once, before the first start.

  python scripts/download_models.py            # face (buffalo_l) + voice + YuNet
  python scripts/download_models.py --no-voice

- InsightFace buffalo_l: only the detector (det_10g) and recognizer (w600k_r50) are kept.
  Models are under a non-commercial research licence (hackathon use).
- OpenCV YuNet: tiny detector used by FACE_RECOGNIZER=dummy only.
- Voice: SpeechBrain ECAPA (downloaded by the voice module itself); Silero VAD ships in its package.
"""
from __future__ import annotations

import argparse
import sys
import urllib.request
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.config import get_settings  # noqa: E402

BUFFALO_URL = "https://github.com/deepinsight/insightface/releases/download/v0.7/{pack}.zip"
BUFFALO_FILES = {"buffalo_l": ("det_10g.onnx", "w600k_r50.onnx"), "buffalo_s": ("det_500m.onnx", "w600k_mbf.onnx")}
YUNET_URL = ("https://github.com/opencv/opencv_zoo/raw/main/models/face_detection_yunet/"
             "face_detection_yunet_2023mar.onnx")


def fetch(url: str, target: Path) -> Path:
    """Stream to disk with progress (big files, slow networks)."""
    print(f"Downloading {url}")
    part = target.with_suffix(target.suffix + ".part")
    with urllib.request.urlopen(url, timeout=60) as response, open(part, "wb") as out:  # noqa: S310
        total = int(response.headers.get("Content-Length") or 0)
        done = 0
        while chunk := response.read(1 << 20):
            out.write(chunk)
            done += len(chunk)
            if total:
                print(f"  {done >> 20} / {total >> 20} MB", end="\r", flush=True)
    part.replace(target)
    print()
    return target


def face_models(models_dir: Path, pack: str) -> None:
    target = models_dir / pack
    wanted = BUFFALO_FILES[pack]
    if all((target / name).exists() for name in wanted):
        print(f"{pack}: already present in {target}")
        return
    target.mkdir(parents=True, exist_ok=True)
    archive_path = fetch(BUFFALO_URL.format(pack=pack), models_dir / f"{pack}.zip")
    with zipfile.ZipFile(archive_path) as archive:
        for member in archive.namelist():
            name = Path(member).name
            if name in wanted:
                (target / name).write_bytes(archive.read(member))
    archive_path.unlink()
    print(f"{pack}: saved to {target}")


def yunet(models_dir: Path) -> None:
    target = models_dir / "yunet" / "face_detection_yunet_2023mar.onnx"
    if target.exists():
        print(f"YuNet: already present in {target}")
        return
    target.parent.mkdir(parents=True, exist_ok=True)
    fetch(YUNET_URL, target)
    print(f"YuNet: saved to {target}")


def voice_models() -> None:
    from voice.embedder import warm_up
    from voice.vad import VoiceActivityDetector

    print("Voice: loading SpeechBrain ECAPA (downloads ~90 MB the first time) and Silero VAD")
    VoiceActivityDetector()
    warm_up()
    print("Voice: ready")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--no-voice", action="store_true")
    args = parser.parse_args()
    settings = get_settings()
    face_models(settings.models_dir, settings.model_pack)
    yunet(settings.models_dir)
    if not args.no_voice:
        voice_models()


if __name__ == "__main__":
    main()
