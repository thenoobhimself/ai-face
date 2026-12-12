# FACEConnect on Supabase: local test and demo script

Branch `feature/supabase-integration`. The mock demo (`VITE_DATA_ADAPTER=mock`,
`CIRCLE_PROVIDER=local`) stays the default and is not affected by anything below.

## How it fits together

```
Owner (web, Supabase auth) --create_invitation--> QR / link
Guest /join/<token> --accept_invitation--> faceTicket (+ voiceTicket)
Guest --photos--> POST /ai/enroll/face  --save_template (AES-256-GCM)--> Supabase
Guest --15 s voice--> POST /ai/enroll/voice --save_template--> Supabase
AI service (CIRCLE_PROVIDER=supabase) --get_circle_templates every 10 s--> recognition
Guest /revoke#code --revoke_consent--> member gone at the next refresh (<= 10 s)
```

Constraints to know before the demo:

- The AI service loads **one** circle: `OWNER_ID` in `ai-service/.env` (the demo owner
  account). A newly signed-up account works in the web app (invite, circle, settings), but
  the AI recognizes only the circle of `OWNER_ID`. For the demo, sign in as the demo owner.
- Email confirmation is ON: a new sign-up must click the link in the confirmation email
  before it can sign in.
- Media never touch the disk on the phone/browser: photos and audio are Blobs in memory,
  uploaded once, then discarded. Supabase stores only encrypted embeddings.

## Local test (one PC, two browser profiles)

1. `ai-service/.env`: `CIRCLE_PROVIDER=supabase` (the other Supabase variables are already
   set). For recognition in front of the PC, use the webcam source and the dev preview:
   `VIDEO_FORMAT=dshow`, `VIDEO_SOURCE=video=<webcam>:audio=<microphone>` (names from
   `python scripts/list_devices.py`), `DEV_PREVIEW=true`.
2. `web/.env`: `VITE_DATA_ADAPTER=supabase`, `AI_PROXY_TARGET=http://localhost:8000`,
   `VITE_DEV_PREVIEW=true`.
3. Start both: `powershell -ExecutionPolicy Bypass -File scripts\dev.ps1` (restart the web
   window if it was already running: `.env` is read at start).
4. Check `http://localhost:8000/ai/health`: `circle.provider` = `supabase`, `circle.last_error` empty.
5. Follow the demo script below. Profile A (normal window) = owner; profile B (a second
   Chrome profile or a private window) = guest. `localhost` counts as a secure context, so
   the camera and the microphone work without https.

Phone as guest: needs https (camera + microphone), so only after deployment on
`faceview.duckdns.org`.

Back to the mock demo: `VITE_DATA_ADAPTER=mock` and `CIRCLE_PROVIDER=local`, restart both.

## Demo script (6 steps, about 4 minutes)

1. **Owner signs in.** Profile A, `http://localhost:5173/login`, demo owner account. Circle
   is empty (or shows existing members). Settings → "Ma voix" → record 15 s, so the wearer's
   own voice is never announced.
2. **Owner invites.** "Inviter" → QR code + link (single use, 48 h). Copy the link.
3. **Guest consents.** Profile B, open the link → "Découvrir et accepter" → tick the face
   box, the optional voice box and the 18+ box → first name + relationship.
4. **Guest enrolls.** 3 to 5 photos with on-screen guidance → "Envoyer mes photos". A
   refused photo is outlined in red with the reason (blurry, head turned...): delete it,
   retake, send again (same ticket). Then read the text aloud for 15 s → "Envoyer". The
   final screen shows the revoke link: keep it.
5. **Recognized.** Profile A, Home → "Démarrer", then `/camera`. Within about 10 s the
   guest appears in the circle as active; their face in front of the camera shows the name
   box and the name is spoken; when they speak, the "🎙 <name> parle" toast appears.
6. **Revoke.** Profile B, open the revoke link → "Retirer mon accord". Within about 10 s
   the AI service drops the templates: the face becomes "unknown" and no name is spoken.
   The member disappears from the owner's circle (refresh).

## Troubleshooting

| Symptom                                    | Check                                                                 |
| ------------------------------------------ | --------------------------------------------------------------------- |
| "L'enregistrement n'est pas disponible"    | AI service not running, or `CIRCLE_PROVIDER` is not `supabase` (503)  |
| "Votre inscription a expiré"               | Ticket older than 30 min or already used: new invitation              |
| Guest enrolled but never recognized        | Owner signed in is not `OWNER_ID`; `/ai/health` `circle.with_face`         |
| Sign-in says email not confirmed           | Click the confirmation email link first                               |
| Photos always refused                      | Light, face size, one face only; the reasons are shown under each one |
