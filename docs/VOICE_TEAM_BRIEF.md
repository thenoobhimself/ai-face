# FACEConnect — Voice AI Team Brief

> Paste this whole file at the start of a conversation with Claude (or any assistant) before working on the voice module.
> Your job: build a **standalone Python speaker recognition pipeline**. No database, no API, no web app; the integrator handles all of that.

---

## 1. Project context (read once)

**FACEConnect** helps people with **prosopagnosia** (face blindness) recognize people they know. Many people with prosopagnosia rely on **voices**, so voice recognition complements face recognition (face hidden, person behind the user, poor lighting).

- A wearable camera (DJI Osmo Pocket 3) streams video **and audio** (AAC) to an AWS server. The integrator decodes it to raw PCM for you.
- The user has a private **circle** of known people who consented and recorded 10–20 s of their voice.
- When someone speaks, the system must say **who** is speaking, or **"Unknown"**.
- The result is later fused with face recognition (integrator's job).

**The most important rule:** a **wrong name is much worse than "Unknown"**. Optimize for **low false positives** first, recall second. Staying silent when unsure is correct behavior.

---

## 2. Your scope

**In scope:**
- Voice activity detection (VAD): find speech in the audio
- Enrollment (voice recording → one embedding per person)
- Recognition (speech segment + known embeddings → name + confidence)
- Live streaming logic (buffering, segmentation, voting, cooldown)
- **Ignoring the wearer's own voice** (the user is closest to the mic and speaks a lot)
- Test dataset, evaluation script, metrics report

**Out of scope (do NOT build):**
- Database / Supabase, REST API, WebSocket, web app, stream decoding from the server
- Speech-to-text, translation, emotion detection
- Model training or fine-tuning (use pretrained models only)

---

## 3. Recommended models

### ✅ Primary choice
| Component | Model | Why |
|---|---|---|
| Voice activity detection | **Silero VAD** (v5, ONNX) | Tiny (~2 MB), very accurate, fast on CPU, MIT license |
| Speaker embedding | **SpeechBrain ECAPA-TDNN** `speechbrain/spkrec-ecapa-voxceleb` | Strong open speaker-verification model (~0.8 % EER on VoxCeleb1), 192-d embeddings, **Apache 2.0** (commercial OK) |
| Audio I/O | `numpy`, `soundfile`, `torchaudio` | |

Install: `pip install speechbrain torch torchaudio silero-vad soundfile numpy`.

### Alternative (if PyTorch is too heavy on the server)
**WeSpeaker ResNet34 (VoxCeleb)** exported to **ONNX**, run with `onnxruntime`. Similar accuracy, Apache 2.0, lighter at runtime. Keep the model behind a thin wrapper (`embedder.py`) so it can be swapped.

### Not recommended here
- pyannote embedding models: good, but gated on Hugging Face (token + terms), heavier setup.
- Resemblyzer: easy but noticeably less accurate.

---

## 4. Target environment

| | Dev | Production |
|---|---|---|
| Machine | Windows PC (microphone / audio files) | AWS EC2 **t4g.small/medium, ARM64, CPU only, 2–4 GB RAM** |
| Python | 3.11+ | 3.11+ |
| Audio format you receive | **16 kHz, mono, float32 in [-1, 1]** numpy arrays | same |

**Performance budget (production):** process audio faster than real time (≥ 3× real time) on CPU; module RAM < 1 GB.

---

## 5. Interface contract (MUST match exactly)

```python
import numpy as np

SAMPLE_RATE = 16000

def enroll(audio: np.ndarray) -> np.ndarray:
    """
    audio: 10–20 s of ONE person speaking, 16 kHz mono float32.
    Returns: one L2-normalized float32 embedding, shape (192,).
    Raises EnrollmentError(reason) if quality is insufficient
    (less than 8 s of speech after VAD, clipping, too noisy, several speakers).
    """

def recognize(segment: np.ndarray, known: dict[str, np.ndarray]) -> dict:
    """
    Stateless. segment: 1.5–4 s of speech, 16 kHz mono float32.
    known: {"person_id": embedding(192,)} — the user's circle only.
    Returns: {"person_id": "abc" | None, "name_key": "abc" | "Unknown",
              "confidence": 0.0–1.0}
    """

class LiveRecognizer:
    """Stateful wrapper for streaming audio: VAD + segmentation + voting + cooldown."""
    def __init__(self, known: dict[str, np.ndarray], wearer: np.ndarray | None = None, **config): ...
    def update_known(self, known: dict[str, np.ndarray], wearer: np.ndarray | None = None) -> None: ...
    def process(self, chunk: np.ndarray, timestamp: float) -> list[dict]:
        """
        chunk: any length (typically 0.1–0.5 s) of 16 kHz mono float32.
        Returns ONLY new confirmed events to announce, e.g.
        [{"type": "voice", "person_id": "abc", "confidence": 0.84,
          "time": 1797031772.4}]
        Empty list most of the time.
        """
```

- `wearer` = the user's own voice embedding (enrolled the same way). Speech matching the wearer is ignored.
- `person_id` is an opaque string given by the integrator.
- All embeddings are **float32, L2-normalized**. Similarity = dot product (cosine).

---

## 6. Pipeline design (recommended)

### Enrollment
1. Resample/validate: 16 kHz mono float32. Reject if clipping > 1 % of samples.
2. Run Silero VAD, keep speech only. Require **≥ 8 s of speech**.
3. Estimate SNR (speech energy vs non-speech energy). Reject if too noisy (start at < 10 dB, calibrate).
4. Split the speech into 3 s windows (50 % overlap) → embedding per window.
5. Consistency check: discard windows with cosine < 0.5 to the median embedding (catches a second speaker or noise burst). Require ≥ 3 windows left.
6. Average remaining embeddings, **re-normalize**.

**Enrollment script for users:** ask the person to read a short neutral paragraph (provide one in French and one in Arabic/Tunisian dialect if relevant) in a quiet room, normal voice, phone at 30 cm.

### Recognition (single segment)
1. Embed the segment → cosine with each known embedding (+ wearer).
2. If best match is the wearer and above threshold → return `"Unknown"` (or a dedicated `"wearer"` key internally, never emitted).
3. Best `s1`, second best `s2`: accept if `s1 ≥ THRESHOLD` **and** `s1 - s2 ≥ MARGIN`.
4. Starting values to calibrate for ECAPA: `THRESHOLD = 0.30`, `MARGIN = 0.07`. Expose them as config.
5. Map similarity to a 0–1 `confidence` (document the mapping).

### Live (LiveRecognizer)
1. Keep a rolling buffer (e.g. last 6 s).
2. Run Silero VAD on incoming chunks (512-sample frames at 16 kHz).
3. When a speech region reaches **2 s**, embed it; continue every **1 s** with a 2–3 s sliding window while speech continues.
4. **Wearer filter** first (skip windows that match the wearer).
5. **Voting**: confirm a speaker when the same `person_id` wins **≥ 2 of the last 3** windows in the same speech turn.
6. **Cooldown**: don't re-announce the same person for 60 s (configurable).
7. Ignore very short utterances (< 1.5 s of speech) and segments with low VAD probability.
8. Overlapping speakers: if consecutive windows disagree, emit nothing.

---

## 7. Evaluation (required)

**Dataset (build it with the team, with consent):**
- 10 enrolled speakers × 20 s enrollment recordings (phone, quiet room)
- Test clips per speaker: 10 × 3–8 s, recorded **with the Osmo Pocket 3** at 1–2 m:
  - quiet room
  - background noise (café / street / TV)
  - mixed languages if relevant (French / Tunisian Arabic)
- **Impostors:** 5+ non-enrolled speakers (crucial for false-positive rate)
- **Wearer clips:** the "user" talking while wearing the camera
- Optional: VoxCeleb1 test pairs for a quick threshold sanity check

**Metrics to report:**
- **False accept rate (FAR)** on impostors. **Target < 2 %**
- **True accept rate (TAR)** at that threshold: **≥ 85 % quiet**, report noisy separately
- **Wearer leakage**: % of wearer speech announced as someone else. **Target ≈ 0**
- **Latency**: time from speech start to confirmed event. **Target < 2.5 s**
- **Real-time factor** on dev PC (and AWS if possible)
- Threshold vs FAR/TAR table (ROC points) to justify the chosen threshold

---

## 8. Deliverables (definition of done)

```
voice/
├── __init__.py          # exports enroll, recognize, LiveRecognizer, EnrollmentError, SAMPLE_RATE
├── embedder.py          # model wrapper (swap ECAPA ↔ WeSpeaker here only)
├── vad.py               # Silero VAD wrapper
├── quality.py           # duration / clipping / SNR checks
├── enroll.py
├── recognize.py
├── live.py              # buffer + VAD + windows + voting + cooldown + wearer filter
├── config.py            # THRESHOLD, MARGIN, window sizes, cooldowns
├── demo.py              # microphone or audio file demo printing who speaks
├── evaluate.py          # computes FAR/TAR/latency on the test dataset
├── requirements.txt     # pinned versions (CPU-only torch)
├── README.md            # install, run demo, run evaluation, config meaning
└── REPORT.md            # metrics, chosen thresholds, known limitations
```

- [ ] Functions match the interface in section 5 exactly
- [ ] `python voice/demo.py --audio test.wav --enroll-dir speakers/` works on a fresh machine
- [ ] `python voice/evaluate.py` reproduces the numbers in REPORT.md
- [ ] No recordings, embeddings or personal data committed to Git (`.gitignore` the dataset)
- [ ] Runs on CPU only; tested on ARM64 Linux if possible

---

## 9. Privacy rules (non-negotiable)

- Never write audio to disk in production code paths (demo/eval may, on local test data only).
- No speech-to-text: the system identifies **who** speaks, never **what** is said.
- Do not log embeddings or scores with identities in production.
- Only compare against the `known` dict passed in.
- The test dataset is collected **with explicit consent** and deleted after the project.

---

## 10. Suggested work split (2 people)

| Person | Owns |
|---|---|
| **Voice 1** | `embedder.py`, `quality.py`, `enroll.py`, dataset collection, `evaluate.py`, threshold calibration, REPORT |
| **Voice 2** | `vad.py`, `recognize.py`, `live.py` (buffer, windows, voting, wearer filter), `demo.py`, speed optimization |

Agree on `config.py` and the interface on day 1. Use recorded files first; the live stream is plugged in by the integrator at the end.
