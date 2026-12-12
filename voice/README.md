# FACEConnect voice module

Says **who** is speaking among a circle of enrolled people, or nothing when unsure.
It never transcribes speech, never writes audio to disk and never logs anything.

Models: Silero VAD (finds speech) and SpeechBrain ECAPA-TDNN (192-d voice embedding), CPU only.

## Install (Python 3.11)

```powershell
python -m venv .venv
.venv\Scripts\activate          # Linux: source .venv/bin/activate
pip install -r voice/requirements.txt
```

The voice model (about 90 MB) is downloaded on first use to `~/.cache/faceconnect_voice`
(change it with the `VOICE_MODEL_DIR` environment variable).

## Use it

```python
from voice import enroll, recognize, LiveRecognizer, EnrollmentError

try:
    embedding = enroll(audio)            # 10-20 s, 16 kHz mono float32
except EnrollmentError as error:
    error.reason                         # see the table below

live = LiveRecognizer({"person_id": embedding}, wearer=wearer_embedding)
events = live.process(chunk, timestamp)  # [] most of the time
```

- `timestamp` is the time of the **first sample** of the chunk, in seconds.
- Use one `LiveRecognizer` per audio stream. Creating it loads the model (several seconds): do it
  at startup, not on the first chunk.
- `update_known(known, wearer)` replaces **both**. Omitting `wearer` turns the wearer filter off.
- `process()` blocks while the model runs: call it from a worker thread, not from the async loop.
- `confidence` is a readable score, not a probability: 0.5 = similarity exactly at the threshold,
  1.0 = similarity of 0.75 or more. It is 0.5 or more only when a name is returned.

| `error.reason` | Meaning |
|---|---|
| `too_short` | Less than 8 s of actual speech |
| `too_noisy` | Background noise too loud |
| `clipping` | Microphone saturated: speak further away |
| `several_speakers` | More than one voice in the recording |
| `invalid_audio` | Wrong format (not mono, not float, NaN...) |

## Demo

```powershell
python voice/demo.py --record speakers/sami.wav                          # record one voice
python voice/demo.py --mic --enroll-dir speakers/ --wearer wearer.wav    # live microphone
python voice/demo.py --audio test.wav --enroll-dir speakers/             # audio or video file
```

Phone recordings (`.m4a`, `.ogg`) and Osmo videos (`.mp4`) can be used directly.

## Evaluation and tests

```powershell
python voice/evaluate.py --dataset dataset/    # folder layout: see the top of evaluate.py
python -m pytest tests                         # decision logic, no model needed
```

Results and chosen thresholds are in [REPORT.md](REPORT.md).

## Settings (`config.py`)

Any of them can be passed to `LiveRecognizer(..., name=value)`.

| Setting | Default | Effect |
|---|---|---|
| `threshold` | 0.45 | Raise it if strangers get a name, lower it if known people are missed |
| `margin` | 0.07 | Minimum lead over the second-best voice |
| `first_window_s` / `hop_s` | 1.5 / 0.5 | Speech before the first decision / between the first decisions |
| `fast_decisions` / `slow_hop_s` | 3 / 1.0 | After 3 decisions in a turn, decide once per second to save CPU |
| `votes_needed` / `votes_window` | 2 / 3 | Agreeing decisions needed to announce a name |
| `cooldown_s` | 60 | Delay before the same name is announced again |

Never commit voices or embeddings: `.gitignore` already excludes `dataset/`, `speakers/` and audio files.
