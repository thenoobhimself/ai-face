# FACEConnect — Vision AI Team Brief

> Paste this whole file at the start of a conversation with Claude (or any assistant) before working on the vision module.
> Your job: build a **standalone Python face recognition pipeline**. No database, no API, no web app; the integrator handles all of that.

---

## 1. Project context (read once)

**FACEConnect** helps people with **prosopagnosia** (face blindness) recognize people they know.

- A wearable camera (DJI Osmo Pocket 3, 720p / 30 fps) streams video to an AWS server.
- The user has a private **circle** of known people who consented and enrolled with 3–5 face photos.
- On each frame, the system must say **who** is in front of the user, or **"Unknown"**.
- The name is then shown and announced by audio in the web app (integrator's job).

**The most important rule:** a **wrong name is much worse than "Unknown"**. Saying "This is your brother" when it's a stranger breaks the user's trust and can be dangerous. Optimize for **low false positives** first, recall second.

---

## 2. Your scope

**In scope:**
- Face detection, quality filtering, alignment, embedding
- Enrollment (photos → one embedding per person)
- Recognition (frame + known embeddings → names + boxes + confidence)
- Temporal smoothing for live video (tracking + voting + cooldown)
- Test dataset, evaluation script, metrics report

**Out of scope (do NOT build):**
- Database / Supabase, REST API, WebSocket, web app, video stream reading from the server
- Model training or fine-tuning (use pretrained models only)

---

## 3. Recommended models

### ✅ Primary choice: InsightFace `buffalo_l`
| Component | Model | Why |
|---|---|---|
| Detection + 5 landmarks | **SCRFD-10G** (`det_10g.onnx`) | Accurate on small/angled faces, gives landmarks for alignment |
| Recognition | **ArcFace ResNet50, WebFace600K** (`w600k_r50.onnx`) | State-of-the-art accuracy among open models, 512-d embeddings |
| Runtime | `onnxruntime` (CPU) | Works on Windows (dev) and ARM64 Linux (AWS) |

Install: `pip install insightface onnxruntime opencv-python numpy`. Models download automatically to `~/.insightface/models/buffalo_l`.

### Fallback if CPU is too slow: InsightFace `buffalo_s`
SCRFD-500M + MobileFaceNet (`w600k_mbf.onnx`). Several times faster, slightly lower accuracy. Same code, just `name="buffalo_s"`.

### ⚠️ License note
InsightFace **pretrained weights are for non-commercial / research use**. That's fine for the prototype and the hackathon. For a future commercial product, the drop-in alternative is **OpenCV YuNet (detection) + SFace (recognition)** from OpenCV Zoo (Apache 2.0, ONNX, very light). **Keep the model behind a thin wrapper** (`embedder.py`) so it can be swapped without touching the rest.

---

## 4. Target environment

| | Dev | Production |
|---|---|---|
| Machine | Windows PC (webcam / video files) | AWS EC2 **t4g.small/medium, ARM64, CPU only, 2–4 GB RAM** |
| Python | 3.11+ | 3.11+ |
| GPU | none assumed | none |

**Performance budget (production):** ≥ 5 processed frames/s for 720p with up to 3 faces, RAM < 1.5 GB for the module.

---

## 5. Interface contract (MUST match exactly)

```python
import numpy as np

def enroll(images: list[np.ndarray]) -> np.ndarray:
    """
    images: 3–5 BGR images (OpenCV format) of ONE person.
    Returns: one L2-normalized float32 embedding, shape (512,).
    Raises EnrollmentError(reason) if quality is insufficient
    (no face, several faces, too blurry, too small, fewer than 3 usable images).
    """

def recognize(frame: np.ndarray, known: dict[str, np.ndarray]) -> list[dict]:
    """
    Stateless, single frame.
    frame: BGR image.
    known: {"person_id": embedding(512,)} — the user's circle only.
    Returns one dict per detected face:
      {"person_id": "abc" | None, "name_key": "abc" | "Unknown",
       "confidence": 0.0–1.0, "bbox": [x1, y1, x2, y2]}
    """

class LiveRecognizer:
    """Stateful wrapper for video: tracking + voting + cooldown."""
    def __init__(self, known: dict[str, np.ndarray], **config): ...
    def update_known(self, known: dict[str, np.ndarray]) -> None: ...
    def process(self, frame: np.ndarray, timestamp: float) -> list[dict]:
        """
        Returns ONLY new confirmed events to announce, e.g.
        [{"type": "face", "person_id": "abc", "confidence": 0.91,
          "bbox": [...], "time": 1797031771.2}]
        Empty list most of the time.
        """
```

- `person_id` is an opaque string given by the integrator. You never handle real names or DB rows.
- All embeddings are **float32, L2-normalized**. Similarity = dot product (cosine).

---

## 6. Pipeline design (recommended)

### Enrollment
1. Detect faces in each image. Reject images with 0 or >1 face.
2. Quality checks per face:
   - Face box ≥ 112 px on its shortest side
   - Sharpness: variance of Laplacian on the face crop above a threshold (calibrate, start ~60)
   - Roughly frontal: yaw within ±30° (estimate from the 5 landmarks)
   - Detection score ≥ 0.6
3. Align with the 5 landmarks (InsightFace does this) → 512-d embedding.
4. Need **≥ 3 usable images**. Average the normalized embeddings, then **re-normalize**.
5. Sanity check: every individual embedding must have cosine ≥ 0.5 with the mean (catches a wrong photo in the set).

### Recognition (single frame)
1. Detect faces (optionally on a downscaled frame, e.g. 640 px wide, then rescale boxes).
2. Skip faces failing quality checks (too small < 60 px, too blurry): return them as `"Unknown"` with confidence 0.
3. Embed → cosine similarity with every known embedding.
4. Best match `s1`, second best `s2`:
   - Accept if `s1 ≥ THRESHOLD` **and** `s1 - s2 ≥ MARGIN` (avoids confusing two similar relatives).
   - Otherwise `"Unknown"`.
5. Starting values to calibrate: `THRESHOLD = 0.45`, `MARGIN = 0.08` (buffalo_l). Expose them as config.
6. Map similarity to a 0–1 `confidence` (document the mapping).

### Live (LiveRecognizer)
1. **Detection every frame** (or every 2nd frame) at reduced resolution.
2. **Simple IoU tracker**: assign a track ID to each face across frames.
3. **Embed only when needed**: on a new track, then every ~1 s or when the face becomes larger/sharper. Don't embed every face every frame.
4. **Voting**: confirm an identity when the same `person_id` wins **≥ 3 of the last 5** embeddings of that track.
5. **Cooldown**: don't re-announce the same person for 60 s (configurable) unless they left the frame for > 10 s.
6. Never emit an event for "Unknown" (the integrator may poll it separately later).

---

## 7. Evaluation (required)

**Dataset (build it with the team, with consent):**
- 10 people enrolled × 5 photos each (phone selfie quality, varied but mostly frontal)
- Test videos: each enrolled person filmed 20–30 s by a chest-height camera, indoor + outdoor, various distances (1–4 m), some head turns
- **Impostors:** 5+ people who are NOT enrolled (crucial for false-positive rate)
- Optional: public set like LFW for a quick sanity check of the threshold

**Metrics to report:**
- **False accept rate (FAR)**: % of impostor faces given a name. **Target < 1 %**
- **True accept rate (TAR)** at that threshold. **Target ≥ 95 %** on good-quality faces
- **Confusion between enrolled people** (wrong name, not Unknown): **target 0**
- Time to first confirmed recognition when a person enters the frame. **Target < 2 s**
- Processing speed (frames/s) on dev PC, and on the AWS instance if possible
- A short table: threshold vs FAR/TAR (ROC points) to justify the chosen threshold

---

## 8. Deliverables (definition of done)

```
vision/
├── __init__.py          # exports enroll, recognize, LiveRecognizer, EnrollmentError
├── embedder.py          # model wrapper (swap InsightFace ↔ SFace here only)
├── quality.py           # size / blur / pose checks
├── enroll.py
├── recognize.py
├── live.py              # tracker + voting + cooldown
├── config.py            # THRESHOLD, MARGIN, cooldowns, sizes
├── demo.py              # webcam or video file demo with boxes + names drawn
├── evaluate.py          # computes FAR/TAR/speed on the test dataset
├── requirements.txt     # pinned versions
├── README.md            # install, run demo, run evaluation, config meaning
└── REPORT.md            # metrics, chosen thresholds, known limitations
```

- [ ] Functions match the interface in section 5 exactly
- [ ] `python vision/demo.py --video test.mp4 --enroll-dir people/` works on a fresh machine
- [ ] `python vision/evaluate.py` reproduces the numbers in REPORT.md
- [ ] No photos, embeddings or personal data committed to Git (`.gitignore` the dataset)
- [ ] Runs on CPU only; tested on ARM64 Linux if possible

---

## 9. Privacy rules (non-negotiable)

- Never write frames or face crops to disk in production code paths (demo/eval may, on local test data only).
- Do not log embeddings or similarity scores with identities in production.
- Only compare against the `known` dict passed in: no global face database.
- The test dataset is collected **with explicit consent** and deleted after the project.

---

## 10. Suggested work split (2 people)

| Person | Owns |
|---|---|
| **Vision 1** | `embedder.py`, `quality.py`, `enroll.py`, dataset collection, `evaluate.py`, threshold calibration, REPORT |
| **Vision 2** | `recognize.py`, `live.py` (tracker, voting, cooldown), `demo.py`, speed optimization |

Agree on `config.py` and the interface on day 1. Use test files (photos, videos) first; the live camera is plugged in by the integrator at the end.
