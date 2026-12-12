# FACEConnect AI service

One Python process that reads the camera stream (video **and** audio), recognizes the
wearer's circle by **face** (vision team core) and **voice** (voice team module), and pushes
events to the web app over a WebSocket (`/ai/ws`).

```
camera/RTSP/webcam+mic ──PyAV──► media reader ─┬─ latest frame ─► face worker  ─┐
                                               └─ 16 kHz audio ─► voice worker ─┴─► /ai/ws (broadcast)
```

| Path | Role |
| --- | --- |
| `app/main.py` | FastAPI app, starts/stops the pipeline (`python -m app.main`) |
| `app/config.py` | Settings from env / `.env` (documented in `.env.example`) |
| `app/schemas.py` | Pydantic models of the WebSocket contract (validated before sending) |
| `app/ws.py` | `/ai/ws` broadcast, `GET /ai/health` |
| `app/media.py` | PyAV: one connection, latest video frame + audio chunks, auto-reconnect |
| `app/pipeline.py` | Threads: reader, face worker, voice worker, circle hot reload |
| `app/circle.py` | `CircleProvider` interface + `LocalJsonProvider` (`data/circle.json`) |
| `app/recognizers/` | `vision_adapter` (vision_core), `voice_adapter` (voice), `dummy_face` (tests), `onnx_face` (InsightFace models without the insightface package), `registry` |
| `modules/vision/` | Vision team core, package `vision_core` (unchanged logic) |
| `modules/voice/` | Voice team module, package `voice` (unchanged) |
| `scripts/` | `download_models.py`, `enroll_local.py`, `list_devices.py` |
| `deploy/` | systemd unit, Caddy snippet |

## Event contract (`/ai/ws`, one JSON message or an array)

```jsonc
// a known person's face was confirmed (voted + cooled down)
{"type":"face","person_id":"p_demo_sami","confidence":0.92,"time":1797031771.2,"bbox":[0.41,0.22,0.55,0.48]}
// a known person's voice was confirmed
{"type":"voice","person_id":"p_demo_lina","confidence":0.81,"time":1797031772.0}
// every processed frame (~5/s): all faces in view, to draw boxes
{"type":"tracks","time":1797031771.2,"tracks":[
  {"track_id":5,"status":"known","person_id":"p_demo_sami","bbox":[0.41,0.22,0.55,0.48]},
  {"track_id":6,"status":"unknown","person_id":null,"bbox":[0.70,0.30,0.78,0.45]},
  {"track_id":7,"status":"pending","person_id":null,"bbox":[0.10,0.35,0.16,0.47]}]}
```

- `bbox` = `[x1, y1, x2, y2]` normalized 0..1 of the processed frame (same aspect as the video).
- `person_id` is opaque (the id of the person in the app's circle). **Never names.**
  No face/voice event for unknown people.
- `confidence`: same readable scale for face and voice: 0.5 = similarity exactly at the
  threshold, 1.0 = similarity ≥ 0.75. The app applies its own sensitivity filter on top.

## Circle from Supabase (`CIRCLE_PROVIDER=supabase`)

The default (`local`) reads `data/circle.json` (current demo). With `supabase` the service
loads the consented circle of `OWNER_ID` through `get_circle_templates` (service role) and
enables the enrollment endpoints used by the web join flow.

| Variable | |
| --- | --- |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | server only (bypasses RLS) |
| `EMBEDDING_KEY` | AES-256 key, base64 of 32 bytes: `python -c "import base64,os; print(base64.b64encode(os.urandom(32)).decode())"`. Same value on every server; never in Supabase or git |
| `OWNER_ID` | auth uid of the demo owner |

- Templates: AES-256-GCM envelope `FC1 | key_id | nonce | ciphertext+tag`, associated data =
  owner, member (or wearer), modality, model, dim: a ciphertext moved to another row does not
  decrypt. Face = one 512-d vector per accepted photo; voice = one 192-d vector. Decrypted in
  memory only (`app/crypto.py`).
- Refresh every `CIRCLE_REFRESH_S` (10 s) and right after an enrollment: a new guest is
  recognized within seconds, a revoked one disappears at the next refresh. Supabase down for
  `CIRCLE_STALE_MAX_S` (120 s) -> circle emptied (fail closed).
- `/ai/health` → `circle`: provider, counts, last error (no ids).

### Enrollment endpoints (multipart, in memory, nothing logged or written)

| Endpoint | Form fields | Success | Errors |
| --- | --- | --- | --- |
| `POST /ai/enroll/face` | `ticket`, `photos` (1-5 images, ≤ 8 MB each) | `{ok, accepted, photos:[{index, ok, reasons}]}` | 422 `not_enough_good_photos` (+ per-photo `reasons`: `no_face`, `several_faces`, `too_small`, `not_visible`, `blurry`, `head_turned`, `different_person`, `unreadable`), 400 `invalid_or_expired_ticket` / `wrong_ticket_type`, 403 `consent_required` |
| `POST /ai/enroll/voice` | `ticket`, `audio` (webm/ogg/mp4/wav, ≤ 10 MB) | `{ok}` | 422 `voice_rejected` + `reason` (`too_short`, `too_noisy`, `clipping`, `several_speakers`, `invalid_audio`), 400, 403 |

Quality is checked **before** the ticket is validated: a rejected upload can be retaken with
the same single-use ticket. A wearer ticket (`member_id = null`) saves the wearer voice.
With `CIRCLE_PROVIDER=local` both endpoints answer 503.

## Run locally on Windows (webcam + microphone)

Python 3.11 to 3.13. From `ai-service\` in PowerShell:

```powershell
cd "e:\D-document\hackathon face\ai-service"
python -m venv .venv
.venv\Scripts\python -m pip install --upgrade pip
.venv\Scripts\python -m pip install -r requirements.txt
.venv\Scripts\python scripts\download_models.py          # ~300 MB once: buffalo_l, YuNet, ECAPA
.venv\Scripts\python -m pytest -q tests modules\voice\tests modules\vision\tests
```

### 1. Enroll the people (person_id = ids of the web mock demo circle)

The mock demo account has `p_demo_sami`, `p_demo_lina`, `p_demo_karim`: rename them in the
app (Cercle → Renommer) with your teammates' names.

```powershell
# You (the wearer): your voice only, so the app never announces you
.venv\Scripts\python scripts\enroll_local.py --wearer --record-voice 15

# Teammate 1: face (5 webcam shots, move the head a little) + voice (15 s, alone, quiet room)
.venv\Scripts\python scripts\enroll_local.py --person-id p_demo_sami --webcam-photos 5
.venv\Scripts\python scripts\enroll_local.py --person-id p_demo_sami --record-voice 15

# Teammate 2
.venv\Scripts\python scripts\enroll_local.py --person-id p_demo_lina --webcam-photos 5
.venv\Scripts\python scripts\enroll_local.py --person-id p_demo_lina --record-voice 15

.venv\Scripts\python scripts\enroll_local.py --list
```

Photo files work too: `--photos C:\photos\sami` (folder or wildcards). Voice files too:
`--voice sami.m4a` (phone recordings and videos are fine). Each photo prints `OK` or why it
was refused (too small, blurry, profile...). At least 3 good photos are needed.

### Voice enrollment for the demo

The script prints a French text to read (keep talking for the whole recording: 8 s of actual
speech are needed), a countdown, the audio level, and a clear reason when it refuses
(`too_short`, `too_noisy`, `clipping`, `several_speakers`). Nothing is saved on refusal.

```powershell
.venv\Scripts\python scripts\enroll_local.py --list-mics                    # * = default mic
.venv\Scripts\python scripts\enroll_local.py --person-id p_demo_sami --record-voice 20 --mic-device 1
```

**Wearer voice (important).** With the Osmo, the loudest voice in the audio is the wearer's.
If the wearer is not enrolled, their voice can be matched to a teammate. Enroll it **from the
Osmo stream itself** (same microphone as during recognition, much better than the PC mic):

```powershell
# Osmo live started in DJI Mimo, VIDEO_SOURCE = the RTMP URL in .env; only the wearer talks
.venv\Scripts\python scripts\enroll_local.py --wearer --stream-voice 25
```

`--stream-voice` also works for a teammate standing 1 m in front of the Osmo
(`--person-id p_demo_sami --stream-voice 25`, the wearer stays silent), which matches real
conditions better than the PC microphone. Fallback without the stream:
`--wearer --record-voice 20`.

### 2. Start the service on the webcam + mic

```powershell
.venv\Scripts\python scripts\list_devices.py              # exact camera / microphone names
copy .env.example .env
```

In `.env`:

```ini
VIDEO_FORMAT=dshow
VIDEO_SOURCE=video=Integrated Camera:audio=Microphone (Realtek(R) Audio)
DEV_PREVIEW=true
```

```powershell
.venv\Scripts\python -m app.main
# check: http://localhost:8000/ai/health  → "media": {"state": "live", ...}
```

### 3. Point the web app at it

In `web\.env`:

```ini
VITE_MOCK_AI_EVENTS=false
AI_PROXY_TARGET=http://localhost:8000
VITE_DEV_PREVIEW=true
```

Then `npm run dev` in `web\`, open http://localhost:5173, sign in with the demo account,
tap **Démarrer**, open **/camera**: the picture is the webcam the service reads
(`/ai/preview.mjpg`, dev only), with a box on each face (name in the person's colour,
"Inconnu", or a faint box while deciding) and the name is spoken once per appearance.

Why a preview: on `/camera` the picture normally comes from the Osmo stream (WHEP), and a
Windows webcam cannot be opened by the browser and the service at the same time. The
preview endpoint answers 404 unless `DEV_PREVIEW=true`, the request comes from this machine
and it was not forwarded by a proxy, so it never works through Caddy.

Note: a person is announced when their face is first confirmed, and again whenever an app
client connects (so someone already in view when you tap Démarrer is still spoken).

If dshow fails with `I/O error` even though the camera is free (some laptop webcams refuse
FFmpeg), use OpenCV: `VIDEO_FORMAT=opencv`, `VIDEO_SOURCE=0`,
`AUDIO_SOURCE=audio=Microphone (Realtek(R) Audio)`.

## Run locally with the Osmo stream (AI on the PC, video from the server)

```
Osmo --RTMP--> MediaMTX (AWS) --WHEP--> web app on the PC (/live proxy)
                             \--RTMP:1935--> AI service on the PC --/ai/ws--> boxes + names
```

1. The PC must reach `faceview.duckdns.org`: networks with a Fortinet DNS filter answer
   `208.91.112.55` (block page) and nothing works. Use a 4G hotspot.
2. `ai-service\.env`: `VIDEO_SOURCE=rtmp://faceview.duckdns.org:1935/live/osmo`,
   `VIDEO_FORMAT=` (empty), `AUDIO_SOURCE=` (empty), `DEV_PREVIEW=false`,
   `FRAME_MAX_WIDTH=1280` (at 640, faces at 2-3 m are too small and dropped),
   `LOG_SIMILARITY=true` to calibrate.
3. `web\.env`: `VITE_MOCK_AI_EVENTS=false`, `AI_PROXY_TARGET=http://localhost:8000`,
   `VITE_DEV_PREVIEW=false`.
4. Enroll (section 1), start the live in DJI Mimo, then from the repo root:
   `powershell -ExecutionPolicy Bypass -File scripts\dev.ps1`. It checks the network,
   starts both servers, waits for `/ai/health` and opens `/camera?debug=1`.

### Diagnose the chain

| Link | Command | Expected |
| --- | --- | --- |
| Network | `Resolve-DnsName faceview.duckdns.org` | `51.20.108.254` (not `208.91.112.55`) |
| Stream | `.venv\Scripts\python scripts\probe_stream.py` | video h264 720p ~30 fps, audio aac, OK |
| Service | http://localhost:8000/ai/health | `media.state` = `live`, `face.known` ≥ 1 |
| Workers | service log, every 5 s | `Stats 5 s: media=live, face 4.8 fps, 1.0 faces/frame, audio 5.0 chunks/s (-38.2 dBFS), voice events 2, best similarity 0.62` |
| Audio | `/ai/health` → `media.audio`, `stats.audio_level_db`, `voice.known`, `voice.wearer` | `true`, -45..-15 while someone talks (≈ -90 = muted mic), ≥ 1, `true` |
| WebSocket | `.venv\Scripts\python scripts\ws_probe.py` | `tracks` ~5/s, `face` when recognized, `voice` when an enrolled person speaks |
| Through Vite | `.venv\Scripts\python scripts\ws_probe.py ws://localhost:5173/ai/ws` | same |
| App | http://localhost:5173/camera?debug=1 (dev) | debug panel: WHEP, socket, messages/s, tracks, last event, circle, AI stream |

Best similarity well under `MATCH_THRESHOLD` (0.45) for an enrolled person in front of the
Osmo: re-enroll with photos closer to the Osmo conditions, or lower the threshold a little.

### Without enrolled people or models: dummy faces

`FACE_RECOGNIZER=dummy` uses OpenCV YuNet for real boxes and gives the faces the demo ids
from left to right (fake names). For UI tests only.

## Deploy on the AWS server

Commands marked **PC** run in PowerShell, **Server** over SSH (`ubuntu@51.20.108.254`).

**PC**: package the service (without the venv) and the circle file, upload:

```powershell
cd "e:\D-document\hackathon face"
tar --exclude=.venv --exclude=__pycache__ --exclude=.pytest_cache --exclude=data --exclude=.env -czf ai-service.tgz ai-service
scp -i "C:\Users\Lenovo\Downloads\keyEC2.pem" ai-service.tgz ubuntu@51.20.108.254:/tmp/
scp -i "C:\Users\Lenovo\Downloads\keyEC2.pem" ai-service\data\circle.json ubuntu@51.20.108.254:/tmp/circle.json
del ai-service.tgz
```

**Server**: install (Python 3.12 through `uv`, because recent Ubuntu Python versions may be
too new for the PyTorch wheels):

```bash
sudo apt-get update && sudo apt-get install -y libsndfile1
curl -LsSf https://astral.sh/uv/install.sh | sh && source ~/.local/bin/env
mkdir -p /home/ubuntu/faceconnect-ai
tar -xzf /tmp/ai-service.tgz -C /home/ubuntu/faceconnect-ai --strip-components=1
cd /home/ubuntu/faceconnect-ai
uv venv --python 3.12 .venv
uv pip install --python .venv/bin/python -r requirements.txt --index-strategy unsafe-best-match
mkdir -p data && mv /tmp/circle.json data/circle.json && chmod 600 data/circle.json
cp .env.example .env            # defaults = the local MediaMTX stream (rtsp://localhost:8554/live/osmo)
.venv/bin/python scripts/download_models.py
.venv/bin/python -m pytest -q tests modules/voice/tests modules/vision/tests
```

If 2 GB of RAM is all you have, add swap first (protects MediaMTX from the OOM killer):

```bash
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

**Server**: systemd service:

```bash
sudo cp /home/ubuntu/faceconnect-ai/deploy/faceconnect-ai.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now faceconnect-ai
sudo systemctl status faceconnect-ai --no-pager
sudo journalctl -u faceconnect-ai -n 50 --no-pager
curl -s http://localhost:8000/ai/health
```

**Server**: Caddy (add the `/ai/*` block before the catch-all, see `deploy/Caddyfile.snippet`):

```bash
sudo cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.bak-$(date +%Y%m%d-%H%M)
sudo nano /etc/caddy/Caddyfile
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy
curl -s https://faceview.duckdns.org/ai/health
```

Update later: re-upload the archive, extract again over `/home/ubuntu/faceconnect-ai`
(`data/` and `.env` are kept), `sudo systemctl restart faceconnect-ai`.

## Server size

Measured footprint of this process: PyTorch + ECAPA (voice) and onnxruntime + buffalo_l
(SCRFD 10G + ArcFace R50) take about **1.2-1.5 GB of RAM**. Next to MediaMTX, Caddy and
Ubuntu, **t4g.small (2 GB, burstable at 20 % CPU baseline) is too small**: it may run out of
memory, and at 5 face frames/s it burns its CPU credits in minutes, then slows to a crawl.

| Instance | vCPU / RAM | Verdict |
| --- | --- | --- |
| t4g.small | 2 / 2 GB, burstable | Too small. Only with swap, `MODEL_PACK=buffalo_s`, `DET_SIZE=320`, `FACE_FPS=2` |
| **t4g.medium** | 2 / 4 GB, burstable | Minimum for the demo (watch CPU credits, enable "unlimited") |
| **c7g.large** | 2 / 4 GB, Graviton3, no credits | Recommended for demo day: steady speed |
| c7g.xlarge | 4 / 8 GB | Comfortable (more faces, higher FPS) |

Resize: stop the instance, Actions → Instance settings → Change instance type, start.
The public IP changes unless it is an Elastic IP: update DuckDNS.

## Privacy

- Frames and audio stay in memory: never written to disk, never logged.
- Only embeddings of the enrolled, consented circle are stored (`data/circle.json`,
  git-ignored, `chmod 600` on the server). Bystander embeddings exist for one frame only.
- Logs and `/ai/health` contain counts and timings only: no names, ids, scores, embeddings.
- The WebSocket has no authentication yet (hackathon): anyone with the URL sees opaque ids
  and boxes, never names. Add a token check before real users.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `probe_stream.py`: `I/O error` on the rtmp URL | The Osmo is not live (`https://faceview.duckdns.org/live/osmo/whep` answers 404 "no stream"), or the network blocks duckdns.org |
| Vite log `self-signed certificate` / no video in the app | DNS filter (Fortinet block page): change network |
| `/ai/health` media `waiting` on Windows, log `I/O error` | Webcam busy (browser tab, Teams) or the Lenovo privacy shutter is on (F8 key / slider). Test: `ffmpeg -f dshow -i "video=Integrated Camera" -frames:v 1 -f null -`. If OpenCV works but dshow does not, use `VIDEO_FORMAT=opencv` |
| `models_dir ... is missing` | `python scripts/download_models.py` |
| No names, boxes stay `pending`/`unknown` | Enroll with good photos; check `--list`; the service reloads `data/circle.json` within 5 s |
| Voice never announced | `/camera?debug=1`: "Audio : morceaux / s" ≈ 5 (else no audio track: enable the mic in DJI Mimo), level not ≈ -90, "Enrôlés … / voix" ≥ 1, "Voix du porteur" = oui. Enroll with `--stream-voice`; speak 2-3 s alone; `VOICE_THRESHOLD` (0.45) |
| `duckdns.org` blocked (Fortinet) but you need the stream | RTMP needs no DNS: `VIDEO_SOURCE=rtmp://51.20.108.254:1935/live/osmo` (WHEP in the browser still needs the name) |
| `insightface` fails to install | Not needed: the default `FACE_ANALYZER=onnx` runs the same models |
