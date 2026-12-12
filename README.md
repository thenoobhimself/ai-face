# FACEConnect AI service

Real-time face recognition restricted to a user's consented circle.
It's a standalone service: it reads a video stream and sends JSON events over WebSocket.

```
 RTSP / webcam / file
        │
 LatestFrameReader ── keeps only the newest frame (no lag build-up, nothing saved)
        │
 SCRFD detector ───── boxes + 5 landmarks; tiny faces dropped
        │
 align 112x112 + ArcFace ── 512-d embedding (L2-normalised)
        │
 Gallery.match ────── cosine similarity vs the circle, threshold + margin
        │
 IoUTracker ───────── same face across frames, vote over N frames
        │
 announcement rules ─ once per track, cooldown per person
        │
 EventHub ── WebSocket /ws/events ──> mobile/web app (shows the name + speaks it)
```

## Setup (Linux, macOS or WSL recommended)

```bash
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env            # then edit it
pytest -q                       # 8 logic tests, no models needed
```
The first run downloads the `buffalo_l` models (~280 MB) to `~/.insightface/models/`.

> **License:** InsightFace's *code* is MIT, but its *pretrained models* are for
> non-commercial research only. That's fine for a university/hackathon prototype.
> A commercial product would need a licence or a different model (see "Replacing the model").

## Run

```bash
# 1. Try the pipeline visually (webcam, file or the RTSP stream)
python scripts/live_preview.py --source 0

# 2. Enroll a consenting person (dev: local JSON store)
python scripts/enroll_folder.py --person-id sami --name Sami --relationship friend photos/sami/*.jpg

# 3. Start the service
uvicorn app.main:app --host 0.0.0.0 --port 8000

# 4. Watch events
python scripts/ws_client.py "ws://localhost:8000/ws/events?token=change-me"
```

Enroll through the API (this is what your backend calls after consent):
```bash
curl -X POST localhost:8000/enroll -H "X-API-Key: change-me" \
  -F person_id=<circle_member uuid> -F name=Sami -F relationship=friend \
  -F files=@1.jpg -F files=@2.jpg -F files=@3.jpg -F files=@4.jpg -F files=@5.jpg
```
The response lists every photo with `ok`, `reasons` (e.g. "photo is blurry") and metrics,
so the app can tell the person which photo to retake.

## Events

```json
{"type": "recognition", "event_id": "…", "stream_id": "osmo", "timestamp": 1797039152.31,
 "frame_size": [1280, 720], "track_id": 5, "status": "known", "person_id": "…",
 "name": "Sami", "relationship": "friend", "confidence": 0.956, "bbox": [x1, y1, x2, y2]}
```
* `recognition`: send this to text-to-speech. Sent **once per person appearance**
  (or once as `"Unknown person"`).
* `tracks`: every processed frame, for drawing boxes. `status` = `pending | known | unknown`.

Speaking it in the web app, no library needed:
```js
const ws = new WebSocket("wss://YOUR_HOST/ws/events?token=...");
ws.onmessage = (m) => {
  const e = JSON.parse(m.data);
  if (e.type === "recognition" && e.status === "known") {
    speechSynthesis.speak(new SpeechSynthesisUtterance(`${e.name}, your ${e.relationship}`));
  }
};
```

## Calibrate the threshold (do this before the demo!)

```bash
python scripts/calibrate.py calib/      # see the docstring for the folder layout
```
Then set `FC_MATCH_THRESHOLD` in `.env`. The default 0.45 is a starting point, not a truth.

## Supabase

Run `sql/schema.sql` in the SQL editor, then set `FC_STORE=supabase`, `FC_SUPABASE_URL`,
`FC_SUPABASE_SERVICE_KEY`. Revoking consent (`consent_status='revoked'`) deletes the
embeddings in the database through a trigger; also call `POST /gallery/reload`
(or `DELETE /persons/{id}`) so the running service forgets the person right away.

## Project structure

```
app/
  config.py                 every setting (FC_* env vars)
  main.py                   FastAPI app, startup, endpoints, WebSocket
  events.py                 thread → asyncio event fan-out
  vision/frame_source.py    latest-frame reader with auto-reconnect
  vision/analyzer.py        FaceAnalyzer interface + InsightFace implementation
  vision/quality.py         enrollment quality gates
  recognition/enrollment.py photos → embeddings (+ same-person check)
  recognition/gallery.py    in-memory circle + matching
  recognition/tracker.py    IoU tracking + temporal voting
  recognition/pipeline.py   live loop + announcement rules
  storage/                  GalleryStore interface, local JSON, Supabase
scripts/                    live_preview, enroll_folder, calibrate, ws_client
sql/schema.sql              tables, consent trigger, Row Level Security
tests/test_core.py          logic tests with fake embeddings
```

## Replacing the model

Write a class with `model_name`, `detect(image)` and `embed(image, face)` (see
`FaceAnalyzer` in `analyzer.py`), build it in `main.py`, re-enroll everyone.
Embeddings from different models can't be compared, so each stored row is tagged with `model_name`.

## Troubleshooting

| Problem | Fix |
|---|---|
| `pip install insightface` fails on Windows | Use WSL2/Linux, or install "Microsoft C++ Build Tools" |
| Video lags more and more | Make sure you use `LatestFrameReader`, lower `FC_DET_SIZE` to 480/320, or use `buffalo_s` |
| Grey or smeared frames from RTSP | TCP transport is already forced; check the upload bandwidth of the phone's hotspot |
| Wrong names | Raise `FC_MATCH_THRESHOLD`, re-run calibration, re-enroll with better photos |
| Known person stays "Unknown" | Faces too small or too far away (check `min_face_px_live`); enrollment photos too different from camera angle |
| `numpy.dtype size changed` | Reinstall insightface after numpy: `pip install --force-reinstall --no-cache-dir insightface` |
