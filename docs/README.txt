FACEConnect — Project Context
Single source of truth for the project. Paste this file at the start of any new conversation to restore full context. Last updated: 2026-12-12

1. Product
FACEConnect is an AI-powered accessibility app for people with prosopagnosia (face blindness). It helps users recognize people they already know in daily life.
User flow (target):
- The user creates an account and a private circle of known people.
- The user generates a QR code invitation (single-use, expires after 48 h).
- The invited person scans it, gives explicit consent, takes 3-5 face photos, and enters their name + relationship.
- The system stores face embeddings (not raw photos) for consented people only.
- A wearable camera films the user's surroundings.
- AI compares detected faces (and voices) only against the user's private, consented circle.
- Match → the person's name is shown and announced discreetly via audio. No match → nothing is announced ("Unknown").
Core rule: a wrong name is much worse than no name. Optimize for low false positives.

2. Hardware
Device | Role
DJI Osmo Pocket 3 | Wearable camera. Pushes RTMP itself over Wi-Fi (the phone does not relay video).
Phone (DJI Mimo) | Configures the camera and starts the live stream. Can also provide the camera's hotspot.
Any phone (iPhone or Android) | Opens the web app in a browser (installable PWA).
Windows PC (Lenovo) | Development machine only. Not in the production path.
Key facts learned:
- In Mimo RTMP mode, the Osmo joins a Wi-Fi network/hotspot and streams directly. That network must have internet access.
- "Start live" in Mimo must be tapped manually. There is no DJI SDK to control the Pocket 3 from a third-party app.
- USB-C webcam (UVC) mode: works on Android and USB-C iPads, not on iPhone (iOS has no UVC support). That is why we use Wi-Fi + a server.
- A browser cannot receive RTMP directly, so a media server is always required between the camera and a web app.

3. Architecture (decided)
Osmo Pocket 3 --Wi-Fi/hotspot (internet)--> RTMP :1935
                                               |
                         AWS EC2 (public IP + domain)
                         ├─ MediaMTX   : RTMP in → WebRTC (WHEP) out
                         ├─ Caddy      : HTTPS :443, serves web app, proxies /live/* → :8889 (and /ai/* → AI service, later)
                         └─ AI service : Python (ai-service/, FastAPI :8000) reads the stream locally (RTSP), sends events over WebSocket
                                               |
                 WebRTC video + recognition events (WebSocket /ai/ws)
                                               ↓
                       Web app (React PWA) on any phone, any network (4G/Wi-Fi)
                                               ↑
                       Supabase (backend delivered in supabase/, web adapter to do): auth, circle, invitations, consent, embeddings
Why this design:
- Every device makes outbound connections to one fixed domain, so it works on any network with no IP changes and no shared Wi-Fi.
- The server has a public IP, so no STUN is needed. TURN is only needed if a client network blocks UDP (TCP fallback on 8189 comes first).
AI placement decision:
- Now: AI runs on the server (Python, InsightFace/OpenCV for faces; a speaker model for voices). The stream is already there, the phone stays light, simpler to build.
- Rule: AI is a separate service that only emits events. Contract (WebSocket /ai/ws, one message or an array; details in ai-service/README.md):
  face:   { "type": "face", "person_id": "<opaque id>", "confidence": 0.92, "time": <unix s>, "bbox": [x1, y1, x2, y2] }
  voice:  { "type": "voice", "person_id": "<opaque id>", "confidence": 0.81, "time": <unix s> }
  tracks: { "type": "tracks", "time": <unix s>, "tracks": [ { "track_id": 5, "status": "pending" | "known" | "unknown", "person_id": "<opaque id>" | null, "bbox": [x1, y1, x2, y2] } ] }
  bbox is normalized 0..1 of the processed frame. face/voice = a confirmed recognition (voted + cooled down) → name shown and announced. tracks = every processed frame (~5/s), all faces in view → boxes on /camera (known = name from the circle, unknown = "Inconnu", pending = faint box).
  Opaque person_id only (no names), no face/voice events for "Unknown". The web app maps person_id → name from the user's circle and drops low-confidence events.
  confidence: same readable scale for face and voice: 0.5 = similarity exactly at the server threshold, 1.0 = similarity >= 0.75. Web filter MIN_CONFIDENCE: low 0.7, medium 0.6, high 0.5 (provisional).
- Later: AI can move on-device (mobile app) for privacy/scale without changing the video pipeline, web app, or database.
Team briefs (standalone Python modules, no DB/API/web):
- docs/VISION_TEAM_BRIEF.md: face detection, enrollment, recognition, tracking, evaluation.
- docs/VOICE_TEAM_BRIEF.md: speaker enrollment (10-20 s of voice) and recognition.
Team deliveries (integrated into main on 2026-12-12):
- Voice module: DELIVERED → ai-service/modules/voice/ (package `voice`; see its README.md and REPORT.md). Match threshold 0.45 (cosine), wearer voice excluded. Tests: 21 passed.
- Vision core: DELIVERED → ai-service/modules/vision/vision_core/ (renamed from the team's `app` package; only the recognition core was kept, their FastAPI service, events and storage were not). InsightFace buffalo_l, match threshold 0.45 + margin 0.06 (to CALIBRATE with scripts/calibrate.py), IoU tracker + temporal voting. Tests: 8 passed.
  The insightface package needs a C++ compiler to install (no Windows wheel): the AI service runs the same buffalo_l ONNX models with onnxruntime (ai-service/app/recognizers/onnx_face.py, FACE_ANALYZER=onnx, default).
- Supabase backend: DELIVERED → supabase/ (schema, RLS, RPCs, cron, seed; contract in supabase/API.md, diagram in supabase/ERD.md, report in supabase/TESTING.md). This is the schema of reference. Tests (npm test in supabase/): 66 PostgreSQL assertions + 3 concurrency scenarios passed.

4. Current infrastructure (LIVE — video working end-to-end)
Item | Value
Cloud | AWS EC2 (Free plan credits)
Region | eu-north-1 (Stockholm)
Instance | t4g.small (ARM64, 2 GB RAM), 20 GB gp3
OS | Ubuntu 26.04 LTS (aarch64)
Public IP | 51.20.108.254
Domain | faceview.duckdns.org (DuckDNS → current IP set to the AWS IP, IPv6 empty)
SSH | ssh -i "C:\Users\Lenovo\Downloads\keyEC2.pem" ubuntu@51.20.108.254
Active security group | launch-wizard-1 (sg-09df54d51d36d1438)
Note: a second security group "security groupe EC2" (sg-02c8fe3dbee8ce6c4) exists but is not attached. All rules live in launch-wizard-1.
Open inbound ports (launch-wizard-1):
Port | Protocol | Purpose
22 | TCP | SSH
80 | TCP | HTTP (Let's Encrypt via Caddy)
443 | TCP | HTTPS web app + WHEP
1935 | TCP | RTMP ingest from camera
8189 | UDP | WebRTC media
8189 | TCP | WebRTC fallback
Services on the server:
Service | Details
MediaMTX v1.22.1 | Binary /usr/local/bin/mediamtx, config /etc/mediamtx/mediamtx.yml, systemd mediamtx.service. webrtcAdditionalHosts: [51.20.108.254]
Caddy 2.6 | Config /etc/caddy/Caddyfile, auto HTTPS
Web root | /var/www/faceconnect/ (until the React app is deployed: index.html = auto-reconnecting WHEP test player)
Caddyfile (current, test player):
faceview.duckdns.org {
  handle /live/* {
    reverse_proxy localhost:8889
  }
  handle {
    root * /var/www/faceconnect
    file_server
  }
}
Caddyfile required for the React app (SPA fallback so deep links like /join/<token> load index.html):
faceview.duckdns.org {
  handle /live/* {
    reverse_proxy localhost:8889
  }
  handle /ai/* {
    reverse_proxy localhost:8000
  }
  handle {
    root * /var/www/faceconnect
    try_files {path} /index.html
    file_server
  }
}
Full deploy procedure (build, upload, backup, cache headers, CSP, rollback): docs/DEPLOY.md.
URLs:
- Camera (Mimo RTMP URL): rtmp://faceview.duckdns.org:1935/live/osmo (720p / 30 fps)
- Web app: https://faceview.duckdns.org
- WHEP endpoint: https://faceview.duckdns.org/live/osmo/whep
- AI WebSocket: wss://faceview.duckdns.org/ai/ws (health: https://faceview.duckdns.org/ai/health), once the AI service is deployed (ai-service/README.md)
- Local stream for the AI service (on server): rtsp://localhost:8554/live/osmo
Daily usage:
1. Turn on the camera and connect it to a Wi-Fi/hotspot with internet.
2. Tap "Start live" in Mimo.
3. Open https://faceview.duckdns.org on any phone → video plays.
Useful commands (server):
sudo systemctl status mediamtx --no-pager
sudo journalctl -u mediamtx -n 30 --no-pager     # see RTMP/WebRTC sessions
sudo systemctl restart mediamtx
sudo systemctl reload caddy
sudo ss -tlnp | grep 1935                        # check RTMP listener
PC check: Test-NetConnection 51.20.108.254 -Port 1935 → must return TcpTestSucceeded : True.

5. Troubleshooting history (lessons learned)
- Oracle Cloud Free: signup failed after card verification. Azure for Students: university ID not recognized. → Moved to AWS.
- DuckDNS: auto-filled the home IP; the AWS IP had been put in the IPv6 field by mistake. Fixed by putting the AWS IP in "current ip" and leaving IPv6 empty.
- Mimo "live broadcast failed": port 1935 was blocked because rules were added to an unattached security group. Fixed by adding the rules to launch-wizard-1.
- Terminal confusion: PS C:\...> = Windows PC; ubuntu@ip-...:~$ = AWS server. Linux commands only go in the server terminal.
- Some networks (DNS filters such as Fortinet) block duckdns.org: the site/proxy reaches a block page. Test from a phone 4G hotspot.
- "npm run dev" fails with "Found another Vite dev process (PID ...)": stale lock left by a Vite that did not shut down cleanly (Windows may reuse the PID for another program). Delete web/node_modules/.vite/lock/*.json, or run npm run dev -- --bypass-lock.

6. Web app (BUILT — web/, phases 1-5 done, on the mock data adapter)
Stack: Vite 8, React 19, TypeScript 6 (strict), Tailwind CSS v4, React Router 7, TanStack Query 5, Vitest + Testing Library + axe-core, vite-plugin-pwa.
Developer guide (architecture, rules, conventions): web/CLAUDE.md.
Data layer: all UI data goes through service interfaces (src/services). Today the adapter is "mock" (browser localStorage). A Supabase adapter will implement the same interfaces with no UI change (VITE_DATA_ADAPTER=supabase).
Mock demo account: demo@faceconnect.app / demo1234 (localStorage key faceconnect.mock.db.v1; clear it to reseed).
Screens (routes):
Route | Purpose
/login, /register | User account
/ | Home: start button, camera/server status
/camera | Live (full screen): video + face boxes + names + voice announcement. Not /live (that prefix belongs to MediaMTX).
/circle | My circle: list, rename, revoke members
/invite | Generate QR invitation + share link
/join/:token | Guest flow (public): summary → consent → identity → photos (live camera guidance or file picker) → done
/revoke#<code> | Guest revokes their consent (public; code in the URL fragment, never sent to servers)
/settings | Audio, cooldown, recognition sensitivity, install app, delete account
Live session: one session for the whole app (keeps running while switching tabs). WHEP player with auto-reconnect (backoff, ICE grace, stall watchdog), AI events over WebSocket (auto-reconnect), recognition filter (min confidence per sensitivity + circle only), speech via speechSynthesis (fr-FR, per-person cooldown, name only), wake lock.
PWA: installable, service worker caches the app shell only (no API data, photos or media), update prompt (never auto-reloads during a live session), offline banner.
Dev mocks: VITE_MOCK_AI_EVENTS=true (fake recognition events every 10-20 s), ?mock=1 on /camera (fake face boxes). Dev-only, absent from production builds.
Local AI service: AI_PROXY_TARGET=http://localhost:8000 (Vite proxies /ai there), VITE_MOCK_AI_EVENTS=false; VITE_DEV_PREVIEW=true + DEV_PREVIEW=true in ai-service shows on /camera the webcam the service reads (a Windows webcam cannot be opened twice), so the boxes match the picture.
Commands (in web/): npm run dev (http://localhost:5173, also on the LAN; proxies /live and /ai to faceview.duckdns.org) | npm run build | npm test | npm run lint | npm run typecheck | npm run format
Definition of done for any change: typecheck, lint, format:check, test, build all pass.
Env: web/.env (git-ignored), documented in web/.env.example. VITE_* values are public (bundled): never put a secret there.
Known limitations (mock adapter):
- Accounts, circle and invitations live in each browser's localStorage. A join link only works in the browser that created it, so a real guest on another phone cannot join yet.
- Photos are captured and counted but not uploaded (no enrollment service yet).
- Real AI events and face boxes come from ai-service (tracks message). Boxes are drawn on the WHEP picture: the AI reads the same stream on the server, with a small time offset.

7. Roadmap
[x] Validate live transmission (Osmo → AWS MediaMTX → WebRTC → phone, any network)
[x] Web app phase 1: scaffold, tooling, router, layout, mock services
[x] Web app phase 2: Live page (WHEP on the real stream), AI events client, speech
[x] Web app phase 3: auth, circle, settings (mock adapter)
[x] Web app phase 4: invite (QR, share link), guest join flow (consent, camera capture), revoke
[x] Web app phase 5: PWA, tests (unit + a11y), build + deploy guide (docs/DEPLOY.md)
[ ] Deploy the React app to the server (docs/DEPLOY.md; Caddyfile needs the SPA fallback)
[ ] Step 0: Secure the stream (publish/read credentials in MediaMTX authInternalUsers; RTMP URL with ?user=...&pass=...). Mandatory before sharing the link.
[x] Supabase backend delivered by the DB team (supabase/, contract in supabase/API.md)
[x] Voice module delivered (ai-service/modules/voice/)
[x] Vision core delivered (ai-service/modules/vision/vision_core/)
[x] Python AI service (ai-service/: one process, PyAV reader + face worker (vision_core) + voice worker (voice module)) → /ai/ws face, voice and tracks; local enrollment script; web /camera boxes from tracks
[ ] Deploy the AI service on the server (ai-service/README.md: venv, systemd faceconnect-ai, Caddy /ai/*) and resize the instance
[ ] Supabase adapter in web/src/services/supabase/ (same interfaces as the mock, real RPCs from supabase/API.md)
[ ] Enrollment: upload guest photos → embeddings (face) and voice samples → speaker embeddings; discard raw media
[ ] Real face boxes source on /camera; latency measurement; privacy hardening
Capacity note: the AI service needs ~1.2-1.5 GB RAM (PyTorch + ECAPA, onnxruntime + buffalo_l) and steady CPU. t4g.small (2 GB, burstable) is too small: t4g.medium minimum, c7g.large recommended for demo day (see ai-service/README.md).

8. Privacy and security requirements
- Stream currently has no authentication: Step 0 is mandatory before sharing the link.
- RTMP from Mimo is unencrypted (prototype only). A future native app should use WHIP over HTTPS or SRT with a passphrase.
- Store encrypted embeddings only; delete raw photos/audio after enrollment. No photos or audio persisted client-side (no localStorage/IndexedDB/cache).
- Never record video: analyze frames live and discard them.
- Keep consent records (who consented, when, which consent version, for which user's circle). The web app sends CONSENT_VERSION with accept_invitation; bump it when the consent text changes.
- Recognize only people in the user's own consented circle. Guests can revoke consent at any time (/revoke).
- Invitation tokens: 256-bit random, single-use, 48 h.
- Never log embeddings, names with confidence scores, or tokens.
- Set an AWS Budget alert ($1) to avoid unexpected charges.

9. Latency
- Realistic glass-to-glass: ~0.6–1.5 s (mostly the camera's RTMP encoder buffer, which Mimo doesn't let us tune; WebRTC adds ~100–300 ms).
- Measure: film a millisecond stopwatch on a screen, photograph it next to the phone, subtract. Repeat 10–20 times, report median + p95.
- Never use HLS for this (multi-second latency).

10. Repository layout
- web/ : React PWA (see web/CLAUDE.md)
- ai-service/modules/voice/ : voice team module (package `voice`, tests in tests/)
- ai-service/modules/vision/ : vision core (package `vision_core`, tests in tests/, dev scripts calibrate.py, enroll_folder.py, live_preview.py in scripts/)
- ai-service/ : FastAPI AI service (app/), wires both modules to the stream and /ai/ws; scripts/ (download_models.py, enroll_local.py, list_devices.py), deploy/ (systemd, Caddy), README.md (run on Windows, deploy on AWS)
- ai-service/data/circle.json : local enrolled embeddings (biometric data, git-ignored)
- supabase/ : DB team backend (migrations, RLS tests, seed, API.md, ERD.md, TESTING.md, BACKEND_README.md; scripts/ with test-local.mjs and test-remote.py; npm test runs in supabase/)
- docs/README.txt : this file (source of truth)
- docs/DEPLOY.md : build + deploy the web app
- docs/VISION_TEAM_BRIEF.md, docs/VOICE_TEAM_BRIEF.md : AI team briefs and event contract
Run the AI tests: cd ai-service && .venv\Scripts\python -m pytest -q tests modules/voice/tests modules/vision/tests
- docs/whep-player-reference.html : original WHEP test player (reference for the Live page)
- CLAUDE.md : instructions for Claude Code

11. Working preferences
- Communication with the developer (Adam): casual French, short and simple answers, step-by-step, copy-paste commands.
- Professional documents: English.
