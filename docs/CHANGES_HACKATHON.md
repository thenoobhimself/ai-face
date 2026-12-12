# FACEConnect: hackathon integration changes

This file lists what changed during the 3-step hackathon plan. The goal is a working demo, clean and modular, not production. The source of truth for the project is still `docs/README.txt`.

| Step | Scope                                                            | Status                                    |
| ---- | ---------------------------------------------------------------- | ----------------------------------------- |
| 0    | Web app phases 1-5 and project docs                              | Committed `e577797`, pushed to `main`     |
| 1    | Bring the teams' work into `main` (voice, vision core, Supabase) | Committed `3fa28cc`, pushed to `main`     |
| 2    | AI service (`ai-service/`) and web overlay fed by live tracks    | Implemented and tested, **not committed** |
| 3    | Web Supabase adapter (`web/src/services/supabase/`)              | Not started                               |

---

## Step 1: integration (commit `3fa28cc`)

Files were copied by path only. The teams' history was not merged.

### From `origin/sahar` (voice and backend)

| Source                              | Destination                       |
| ----------------------------------- | --------------------------------- |
| `voice/`                            | `ai-service/modules/voice/`       |
| `tests/test_voice.py`               | `ai-service/modules/voice/tests/` |
| `supabase/`                         | `supabase/`                       |
| `scripts/`                          | `supabase/scripts/`               |
| `.env.example`                      | `supabase/.env.example`           |
| `README.md`                         | `supabase/BACKEND_README.md`      |
| `package.json`, `package-lock.json` | `supabase/`                       |

Adjustments:

- `test_voice.py` now builds its `sys.path` from `parents[2]`.
- `supabase/scripts/test-local.mjs` uses paths relative to `supabase/`.
- The `check` script in `supabase/package.json` checks `examples/app.js`, `scripts/test-local.mjs`, `examples/ai_server.py` and `scripts/test-remote.py`.
- The links in `BACKEND_README.md` were fixed.

### From `origin/vision` (vision core)

- `app/vision`, `app/recognition` and their config were copied to `ai-service/modules/vision/vision_core/`.
  - Imports were renamed from `app.` to `vision_core.`.
  - The storage, Supabase and API key fields were removed from `config.py`. `local_store_path` was kept.
- `tests/test_core.py` was copied, with a `conftest.py` that adds the module to the path.
- `scripts/calibrate.py`, `enroll_folder.py` and `live_preview.py` were copied. They use `scripts/local_store.py`, copied from the vision team's `app/storage/local_store.py`.
- The vision team's `main.py`, `events.py`, `storage/*` and `sql/schema.sql` were not copied, as the plan asked.
- `modules/vision/requirements.txt` was trimmed to the core dependencies.

### Repository

- The root `.gitignore` merges the rules from all branches. New patterns keep personal data out of git: `*.wav`, `*.mp4`, `*.npy`, `*.jpg`, `*.jpeg`, `*.heic`, `photos/`, `speakers/`, `wearer.*`, `datasets/`. The `*.png`, `data/` and `calib/` patterns apply to `ai-service/**` only, so the web icons stay tracked.
- `docs/README.txt` now has the delivery status, the layout and the roadmap.

### Tests

| Suite                    | Result                                                            |
| ------------------------ | ----------------------------------------------------------------- |
| Voice (pytest)           | 21 passed                                                         |
| Vision (pytest)          | 8 passed                                                          |
| Supabase `npm test`      | 66 PostgreSQL assertions, 3 concurrency scenarios, seed: all pass |
| Supabase `npm run check` | Pass                                                              |

---

## Step 2: AI service and live overlay (uncommitted)

### Architecture

The service is one FastAPI process with threads:

```
media source (RTMP/RTSP, file or webcam via PyAV)
   ├─ video frames ─► face-worker  (vision_core, ~5 fps) ─┐
   └─ audio 16 kHz ─► voice-worker (voice module)         ├─► Broadcaster ─► WebSocket /ai/ws
circle-watch (reloads data/circle.json on change) ────────┘
```

### Event contract (`/ai/ws`)

| Message  | Content                                                           | When                                                           |
| -------- | ----------------------------------------------------------------- | -------------------------------------------------------------- |
| `face`   | `person_id`, `confidence`, `time`, `bbox` (normalized 0..1)       | A known person is recognized                                   |
| `voice`  | `person_id`, `confidence`, `time`                                 | A known voice is recognized; the wearer's own voice is ignored |
| `tracks` | Every face in view (`known`, `unknown` or `pending`, with a bbox) | About 5 times per second                                       |

- Messages carry only opaque `person_id` values, never names.
- No event is sent for unknown people. Unknown faces appear in `tracks` only.
- Every message is validated by pydantic (`extra="forbid"`).
- Confidence uses one scale for face and voice: 0 at similarity 0, 0.5 at the threshold, 1.0 at similarity 0.75 or more.

### New files in `ai-service/`

| File                                            | Purpose                                                                                                                                         |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `app/config.py`                                 | Settings from `.env` (pydantic-settings)                                                                                                        |
| `app/schemas.py`                                | `FaceEvent`, `VoiceEvent`, `TracksMessage`, bbox normalization                                                                                  |
| `app/ws.py`                                     | Thread-safe broadcaster. Routes `/ai/ws`, `/ai/health` (counts only) and `/ai/preview.mjpg` (dev only)                                          |
| `app/circle.py`                                 | `CircleProvider` protocol and `LocalJsonProvider` (`data/circle.json`, atomic writes, hot reload)                                               |
| `app/media.py`                                  | PyAV reader with reconnect backoff. Video is downscaled. Audio goes into 200 ms chunks at 16 kHz mono. Frames and audio stay in memory          |
| `app/pipeline.py`                               | Face, voice and circle-watch worker threads                                                                                                     |
| `app/main.py`                                   | App factory and lifespan. Run with `python -m app.main`                                                                                         |
| `app/recognizers/onnx_face.py`                  | `OnnxFaceAnalyzer`: buffalo_l models (SCRFD detection + ArcFace) run with onnxruntime                                                           |
| `app/recognizers/vision_adapter.py`             | Wraps `vision_core` and turns its events into the contract                                                                                      |
| `app/recognizers/voice_adapter.py`              | Wraps the voice module's `LiveRecognizer`                                                                                                       |
| `app/recognizers/dummy_face.py`                 | YuNet detector that assigns fixed ids, for testing without enrollment                                                                           |
| `app/recognizers/registry.py`                   | Picks the recognizers from settings                                                                                                             |
| `scripts/download_models.py`                    | Downloads the buffalo_l, YuNet and voice models                                                                                                 |
| `scripts/enroll_local.py`                       | Enrolls faces (photos or webcam) and voices (file or mic) into the circle, plus the wearer's voice, all in memory. Also `--list` and `--remove` |
| `scripts/list_devices.py`                       | Lists Windows camera and microphone names (dshow)                                                                                               |
| `deploy/faceconnect-ai.service`                 | systemd unit for the server                                                                                                                     |
| `deploy/Caddyfile.snippet`                      | `handle /ai/* { reverse_proxy localhost:8000 }`, placed before the catch-all                                                                    |
| `tests/test_smoke.py`                           | 11 tests: contract, circle, adapters, ONNX model, WebSocket and health                                                                          |
| `requirements.txt`, `.env.example`, `README.md` | Pinned dependencies, documented settings, Windows run and AWS deploy guide                                                                      |

### Web changes (`web/src/features/live/`)

| File                                                                      | Change                                                                                                                                            |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `types.ts`                                                                | The face bbox is normalized. New types `AiTrack`, `AiTracksMessage` and `AiMessage`                                                               |
| `lib/parseAiEvent.ts`                                                     | New `parseAiTracks`. `parseAiMessage` returns events and tracks                                                                                   |
| `lib/aiEventsClient.ts`, `hooks/useAiEvents.ts`                           | New `onTracks` callback                                                                                                                           |
| `lib/recognition.ts`                                                      | `MIN_CONFIDENCE` lowered to low 0.7, medium 0.6, high 0.5 (still provisional)                                                                     |
| `lib/faceDetections.ts`                                                   | `tracksToDetections`: a known face gets its circle name and colour, a person outside the circle shows as unknown, a pending face gets a faint box |
| `components/LiveSessionProvider.tsx`, `liveSessionContext.ts`             | Keeps the last tracks message (cleared after 1.5 s without one) and exposes `session.faces`                                                       |
| `hooks/useFaceDetections.ts`                                              | Returns live faces, or the dev mock with `?mock=1`                                                                                                |
| `components/FaceOverlay.tsx`                                              | Works over a `<video>` or an `<img>`. Pending faces have no label                                                                                 |
| `components/LivePage.tsx`                                                 | Dev preview: shows `/ai/preview.mjpg` instead of WHEP                                                                                             |
| `shared/config/env.ts`, `vite-env.d.ts`, `vite.config.ts`, `.env.example` | `VITE_DEV_PREVIEW`, and `AI_PROXY_TARGET` for the Vite `/ai` proxy                                                                                |
| Tests                                                                     | `parseAiEvent`, `faceDetections`, `FaceOverlay` and `recognition` updated                                                                         |

`web/CLAUDE.md` and `docs/README.txt` were updated to match.

### Decisions and deviations from the plan

1. **InsightFace was replaced by an ONNX analyzer.** InsightFace needs a C++ compiler to install, and the dev PC has none. `onnx_face.py` runs the same buffalo_l models with the same alignment and normalization, so the embeddings are compatible. It also avoids compiling anything on the ARM server.
   - Check: the same face flipped or resized gives a similarity of about 0.96. A random vector gives 0.05.
2. **Confidence scale.** The old web thresholds (0.75 for medium) would have dropped almost every recognition. Face and voice now use the voice team's scale, and the web thresholds were lowered to match.
3. **Dev preview (added).** On Windows, the browser and the service cannot open the same webcam. With `DEV_PREVIEW=true` and `VITE_DEV_PREVIEW=true`, `/camera` shows the frames the service reads, so the boxes match the picture.
   - It is off by default.
   - The route answers 404 to non-local clients and to requests that came through a proxy.
   - The web code for it is dev-only.
4. **One announcement per appearance.** This is the vision team's logic. A person already in view before the app connects keeps a labelled box, but is announced again only after leaving and coming back, or after the cooldown.

### Privacy

- Frames and audio are never written to disk. Enrollment captures stay in memory.
- Logs never contain embeddings, names, tokens or per-person scores. Media errors log the error type only.
- `/ai/health` returns counts and timings only.
- `.env`, `data/circle.json`, photos and voice recordings are git-ignored.

### Tests

| Suite                                             | Result                                                                                                                       |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Python (`tests`, voice and vision modules)        | 40 passed, including the real ONNX model                                                                                     |
| Web typecheck, lint, format:check, build          | Pass                                                                                                                         |
| Web Vitest                                        | 81/81                                                                                                                        |
| End to end on a synthetic video (1 enrolled face) | Pass: pending track, then `face` event with the correct `person_id`, then known track. About 4.6 fps, about 220 ms per frame |

Not yet tested:

- Voice recognition with real enrolled voices.
- The live Osmo stream. The office network's DNS filter (Fortinet) blocks `duckdns.org`, so this needs a network that allows it, such as a 4G hotspot.

### Server sizing

A t4g.small (2 GB, burstable CPU) is too small:

- the service uses about 1.2 to 1.5 GB of RAM (torch, speechbrain and two ONNX models);
- 5 frames per second use up the CPU credits quickly.

Use a t4g.medium at minimum. A c7g.large is recommended for the demo.

---

## Step 2b: end-to-end fixes and debug tools

Problem: nothing was visible in the web app. Each link was checked; the breaks found and the fixes:

| Link          | Finding                                                                                                                                                                                                                                                      | Fix                                                                                                   |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| Network       | The office Wi-Fi ("Etudiant") intercepts DNS: `faceview.duckdns.org` resolves to the Fortinet block page `208.91.112.55`, even through 1.1.1.1. Node then gets a self-signed certificate, so the Vite `/live` proxy fails (no video) and the RTMP read fails | Not fixable in code: use a 4G hotspot. `scripts/dev.ps1` detects it                                   |
| Stream        | MediaMTX answered "no stream is available on path 'live/osmo'" during the tests (Osmo not live). RTMP read on 1935 is the path used; port 8554 (RTSP) is closed on AWS and is not needed                                                                     | `scripts/probe_stream.py`                                                                             |
| Face size     | `FRAME_MAX_WIDTH=640` halved the 720p frame: faces at 2-3 m fell under `MIN_FACE_PX=40` and were dropped before recognition                                                                                                                                  | `FRAME_MAX_WIDTH=1280`, `MIN_FACE_PX=32` (detection still runs at `DET_SIZE`)                         |
| Announcements | A person already in view before the app connected was announced into the void and never again (no `face` event, so no speech)                                                                                                                                | The service re-announces the people in view whenever a WebSocket client connects (contract unchanged) |
| Circle        | `data/circle.json` did not exist: nobody enrolled                                                                                                                                                                                                            | Enrollment guide; `dev.ps1` warns                                                                     |
| Speech        | Chrome sometimes never fires `onend`: the queue counter stuck at 2 and blocked every later announcement                                                                                                                                                      | Counter reset when `speechSynthesis` is idle                                                          |
| Webcam        | FFmpeg dshow returns `I/O error` for this laptop camera while OpenCV DirectShow works                                                                                                                                                                        | `VIDEO_FORMAT=opencv` (+ `AUDIO_SOURCE` for the mic); enrollment uses DirectShow                      |

Added:

- the service logs one stats line every 5 s: media state, face fps, faces per frame, audio chunks/s, and the best similarity when `LOG_SIMILARITY=true` (dev, no identity);
- `/ai/health` adds `faces`, `audio_chunks_per_s` and `messages_sent`;
- `scripts/probe_stream.py`, `scripts/ws_probe.py`, and `scripts/dev.ps1` (repo root);
- the `/camera?debug=1` debug panel (dev only);
- a smoke test for the re-announcement.

Verified on a test video, through the Vite proxy: health OK, `tracks` about 2.5 to 5 per second, a `face` event with the right `person_id` for each new client, and audio at 5 chunks/s. Python: 41 tests pass. Web: typecheck, lint, format, build and tests pass.

Not verified: the live Osmo (stream offline and network blocked during the session) and real voices.

## Running the demo with the Osmo (local AI service)

```
Osmo ─RTMP─► server (MediaMTX) ─WHEP─► web app on the PC (video)
                              └─RTMP─► AI service on the PC ─► /ai/ws ─► boxes and names
```

1. Put the PC on a network that allows `duckdns.org` (for example a 4G hotspot).
2. Start the Osmo live stream to `rtmp://faceview.duckdns.org:1935/live/osmo`.
3. In `ai-service/.env`, set `VIDEO_SOURCE=rtmp://faceview.duckdns.org:1935/live/osmo`, `VIDEO_FORMAT=` (empty) and `DEV_PREVIEW=false`.
4. In `web/.env`, set `VITE_MOCK_AI_EVENTS=false`, `AI_PROXY_TARGET=http://localhost:8000` and `VITE_DEV_PREVIEW=false`.
5. Enroll people from photos with `scripts/enroll_local.py --person-id p_demo_sami --photos "<folder>\*.jpg"`. Enroll voices with `--record-voice 15`, and the wearer's voice with `--wearer --record-voice 15`.
6. Start the service with `.venv\Scripts\python -m app.main`, then start the web app with `npm run dev`.
7. Open http://localhost:5173 and sign in with the demo account. Go to the Camera tab and press Start. Rename the demo members in the Circle tab so the real names are shown.

## Next: step 3

Implement the Supabase adapter in `web/src/services/supabase/`:

- use the same interfaces as the mock adapter and the real RPC names from `supabase/API.md`;
- select it with `VITE_DATA_ADAPTER=supabase`;
- keep the mock adapter as the default;
- use only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, never the service role key.
