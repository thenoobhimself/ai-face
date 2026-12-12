"""Measure false accepts, true accepts, wearer leakage, latency and speed.

  python voice/evaluate.py --dataset dataset/

dataset/
  enroll/<person>.wav           one 10-20 s recording per known person
  test/<person>/*.wav           3-8 s clips of known people
  impostors/<person>/*.wav      clips of people who are NOT enrolled
  wearer.wav                    optional: enrollment of the wearer
  wearer/*.wav                  optional: clips where only the wearer speaks

Put "noisy" in a clip's file or folder name to report it separately.
Every clip goes through LiveRecognizer, exactly like the real stream.
"""
import argparse
import sys
import time
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from voice import SAMPLE_RATE, EnrollmentError, LiveRecognizer, enroll, live  # noqa: E402
from voice.audio_io import audio_files, load_audio  # noqa: E402
from voice.config import DEFAULT  # noqa: E402
from voice.vad import FRAME, speech_probabilities  # noqa: E402

CHUNK = SAMPLE_RATE // 5


def cache_embeddings() -> None:
    """The same windows come back for every threshold: compute each of them once."""
    cache, original = {}, live.embed

    def cached(audio):
        key = audio.tobytes()
        if key not in cache:
            cache[key] = original(audio)
        return cache[key]

    live.embed = cached


def run_clip(recognizer: LiveRecognizer, audio: np.ndarray) -> list[dict]:
    # Trailing silence lets the last frames through, as in a continuous stream.
    audio = np.concatenate([audio, np.zeros(SAMPLE_RATE // 2, np.float32)])
    events = []
    for start in range(0, len(audio), CHUNK):
        events += recognizer.process(audio[start : start + CHUNK], start / SAMPLE_RATE)
    return events


def load_clips(root: Path) -> list[dict]:
    clips = []
    for kind in ("test", "impostors", "wearer"):
        for path in audio_files(root / kind):
            relative = path.relative_to(root / kind)
            audio = load_audio(path)
            speech = np.flatnonzero(speech_probabilities(audio) >= DEFAULT.vad_threshold)
            clips.append(
                {
                    "kind": kind,
                    "person": relative.parts[0] if kind != "wearer" else None,
                    "noisy": "noisy" in str(relative).lower(),
                    "audio": audio,
                    "speech_start": speech[0] * FRAME / SAMPLE_RATE if speech.size else 0.0,
                    "speech_s": speech.size * FRAME / SAMPLE_RATE,
                }
            )
    return clips


def evaluate(clips, known, wearer, threshold: float, margin: float) -> dict:
    result = {k: [] for k in ("quiet", "noisy", "wrong_name", "false_accept", "leak", "latency")}
    for clip in clips:
        recognizer = LiveRecognizer(known, wearer, threshold=threshold, margin=margin)
        events = run_clip(recognizer, clip["audio"])
        names = {event["person_id"] for event in events}
        if clip["kind"] == "test":
            correct = clip["person"] in names
            result["noisy" if clip["noisy"] else "quiet"].append(correct)
            result["wrong_name"].append(bool(names - {clip["person"]}))
            if correct:
                first = next(e for e in events if e["person_id"] == clip["person"])
                result["latency"].append(first["time"] - clip["speech_start"])
        else:
            result["false_accept" if clip["kind"] == "impostors" else "leak"].append(bool(names))
    return result


def rate(values: list[bool]) -> str:
    return f"{np.mean(values):6.1%} ({sum(values)}/{len(values)})" if values else "no data"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    parser.add_argument("--dataset", type=Path, default=Path("dataset"))
    args = parser.parse_args()

    known = {}
    for path in audio_files(args.dataset / "enroll"):
        try:
            known[path.stem] = enroll(load_audio(path))
        except EnrollmentError as error:
            print(f"REFUSED enrollment: {path.stem} ({error})")
    if not known:
        sys.exit(f"No usable recording in {args.dataset / 'enroll'}")
    wearer_files = [p for p in args.dataset.glob("wearer.*") if p.is_file()]
    wearer = enroll(load_audio(wearer_files[0])) if wearer_files else None
    clips = load_clips(args.dataset)
    unknown_folders = {c["person"] for c in clips if c["kind"] == "test"} - set(known)
    if unknown_folders:
        print(f"WARNING: test folders without enrollment, always counted as missed: {unknown_folders}")
    short = sum(c["speech_s"] < DEFAULT.first_window_s + DEFAULT.hop_s for c in clips)
    print(f"{len(known)} enrolled, wearer: {'yes' if wearer is not None else 'no'}, {len(clips)} clips")
    print(f"{short} clips have under 2 s of speech: no name can be confirmed on them\n")

    cpu = time.process_time()
    start = time.perf_counter()
    cache_embeddings()
    main_result = evaluate(clips, known, wearer, DEFAULT.threshold, DEFAULT.margin)
    elapsed = time.perf_counter() - start
    cpu = time.process_time() - cpu
    audio_s = sum(len(c["audio"]) / SAMPLE_RATE + 0.5 for c in clips)

    print(f"Current settings: threshold {DEFAULT.threshold}, margin {DEFAULT.margin}")
    print(f"  True accept, quiet     {rate(main_result['quiet'])}   target >= 85%")
    print(f"  True accept, noisy     {rate(main_result['noisy'])}")
    print(f"  Wrong name given       {rate(main_result['wrong_name'])}   target ~ 0")
    print(f"  False accept, unknown  {rate(main_result['false_accept'])}   target < 2%")
    print(f"  Wearer announced       {rate(main_result['leak'])}   target ~ 0")
    if main_result["latency"]:
        median, p95 = np.percentile(main_result["latency"], [50, 95])
        print(f"  Speech start to event  median {median:.2f} s, p95 {p95:.2f} s   target < 2.5 s")
        print("                         (audio time; add one decision of compute time)")
    print(f"  Speed                  {audio_s / elapsed:.1f}x real time, {cpu / elapsed:.1f} cores used\n")

    print("threshold | true accept | wrong name | false accept | wearer announced")
    for threshold in np.arange(0.25, 0.65, 0.05):
        r = evaluate(clips, known, wearer, float(threshold), DEFAULT.margin)
        cells = [r["quiet"] + r["noisy"], r["wrong_name"], r["false_accept"], r["leak"]]
        print(f"   {threshold:.2f}   | " + " | ".join(rate(c) for c in cells))


if __name__ == "__main__":
    main()
