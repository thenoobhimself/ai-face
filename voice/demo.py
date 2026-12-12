"""Demo: print who is speaking, from an audio file or the microphone.

  python voice/demo.py --record speakers/sami.wav                  # record a voice
  python voice/demo.py --audio test.wav --enroll-dir speakers/     # recognize in a file
  python voice/demo.py --mic --enroll-dir speakers/ --wearer me.wav
"""
import argparse
import queue
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from voice import SAMPLE_RATE, EnrollmentError, LiveRecognizer, enroll  # noqa: E402
from voice.audio_io import audio_files, load_audio  # noqa: E402
from voice.config import DEFAULT  # noqa: E402
from voice.vad import FRAME, VoiceActivityDetector  # noqa: E402

CHUNK = SAMPLE_RATE // 5  # 0.2 s


def beep(frequency: float) -> None:
    import sounddevice

    t = np.arange(int(0.4 * SAMPLE_RATE)) / SAMPLE_RATE
    sounddevice.play(0.3 * np.sin(2 * np.pi * frequency * t).astype(np.float32), SAMPLE_RATE)
    sounddevice.wait()


def record(path: Path, speech_s: float, max_s: float = 90.0) -> None:
    """Records from the high beep until enough SPEECH is heard, then beeps low."""
    import sounddevice
    import soundfile

    path.parent.mkdir(parents=True, exist_ok=True)
    vad = VoiceActivityDetector()
    input("Press Enter, then speak after the beep...")
    beep(880)
    frames, heard = [], 0
    with sounddevice.InputStream(SAMPLE_RATE, FRAME, channels=1, dtype="float32") as stream:
        while heard * FRAME < speech_s * SAMPLE_RATE and len(frames) * FRAME < max_s * SAMPLE_RATE:
            frame = stream.read(FRAME)[0][:, 0].copy()
            frames.append(frame)
            heard += vad.probability(frame) >= DEFAULT.vad_threshold
    beep(440)
    audio = np.concatenate(frames)
    print(f"{heard * FRAME / SAMPLE_RATE:.0f} s of speech in {len(audio) / SAMPLE_RATE:.0f} s")
    try:
        enroll(audio)
    except EnrollmentError as error:
        sys.exit(f"REFUSED, nothing saved, please record again ({error})")
    soundfile.write(path, audio, SAMPLE_RATE)
    print(f"Quality OK, saved {path}")


def enroll_files(folder: str) -> dict[str, np.ndarray]:
    """One file per person; the file name is the person."""
    known = {}
    for path in audio_files(folder):
        try:
            known[path.stem] = enroll(load_audio(path))
            print(f"  enrolled  {path.stem}")
        except EnrollmentError as error:
            print(f"  REFUSED   {path.stem} ({error})")
    return known


def show(events: list[dict], origin: float = 0.0) -> None:
    for event in events:
        print(
            f"[{event['time'] - origin:6.1f} s] {event['person_id']}"
            f"  (confidence {event['confidence']:.2f})",
            flush=True,
        )


def run_file(path: str, recognizer: LiveRecognizer) -> None:
    audio = load_audio(path)
    for start in range(0, len(audio), CHUNK):
        show(recognizer.process(audio[start : start + CHUNK], start / SAMPLE_RATE))


def run_microphone(recognizer: LiveRecognizer) -> None:
    import sounddevice

    chunks: queue.Queue = queue.Queue()
    position = 0
    with sounddevice.InputStream(
        SAMPLE_RATE,
        CHUNK,
        channels=1,
        dtype="float32",
        callback=lambda data, *_: chunks.put(data[:, 0].copy()),
    ):
        print("Listening. Ctrl+C to stop.")
        while True:
            chunk = chunks.get()
            show(recognizer.process(chunk, position / SAMPLE_RATE))
            position += len(chunk)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--audio", help="audio or video file to analyze")
    source.add_argument("--mic", action="store_true", help="listen to the microphone")
    source.add_argument("--record", type=Path, help="record a voice into this .wav file")
    parser.add_argument("--seconds", type=float, default=15, help="seconds of speech for --record")
    parser.add_argument("--enroll-dir", help="folder with one recording per person")
    parser.add_argument("--wearer", help="recording of the person wearing the camera")
    parser.add_argument("--cooldown", type=float, default=60, help="seconds before repeating a name")
    args = parser.parse_args()

    if args.record:
        record(args.record, args.seconds)
        return
    if not args.enroll_dir:
        parser.error("--enroll-dir is required")
    print("Enrolling voices...")
    known = enroll_files(args.enroll_dir)
    if not known:
        sys.exit("No usable voice in the enrollment folder.")
    wearer = enroll(load_audio(args.wearer)) if args.wearer else None
    recognizer = LiveRecognizer(known, wearer, cooldown_s=args.cooldown)
    if args.audio:
        run_file(args.audio, recognizer)
    else:
        try:
            run_microphone(recognizer)
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
