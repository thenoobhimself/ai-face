# FACEConnect web app

React PWA (mobile-first) for people with prosopagnosia: live video from a wearable camera,
recognized names shown and announced. Project context and infrastructure:
`../docs/README.txt` (source of truth). AI event contract: `../docs/VISION_TEAM_BRIEF.md`,
`../docs/VOICE_TEAM_BRIEF.md`.

## Commands (run in `web/`)

| Command                 | What                                                 |
| ----------------------- | ---------------------------------------------------- |
| `npm run dev`           | Dev server (http://localhost:5173, also on the LAN)  |
| `npm run build`         | Typecheck + production build to `dist/`              |
| `npm run preview`       | Serve `dist/` locally                                |
| `npm run typecheck`     | `tsc -b`                                             |
| `npm run lint`          | ESLint (type-aware, includes the architecture guard) |
| `npm run format`        | Prettier (with Tailwind class sorting)               |
| `npm test`              | Vitest once; `npm run test:watch` to watch           |
| `npm run test:coverage` | Coverage report (summary + `coverage/index.html`)    |
| `npm run icons`         | Regenerate PWA icons from `public/logo.svg`          |

Definition of done for any change: `typecheck`, `lint`, `format:check`, `test`, `build` all pass.

Mock demo account (mock adapter only): `demo@faceconnect.app` / `demo1234`. The mock data lives
in localStorage under `faceconnect.mock.db.v1`; clear it to reseed.

## Stack

Vite 8, React 19, TypeScript 6 (strict + `noUncheckedIndexedAccess` + `exactOptionalPropertyTypes`),
Tailwind CSS v4 (CSS-first config in `src/index.css`), React Router 7 (data router, import from
`react-router`), TanStack Query 5, Vitest 5 + Testing Library (jsdom).

## Architecture

```
src/
  main.tsx              Composition root: services + queryClient + router, created once
  index.css             Tailwind import + design tokens (@theme)
  app/                  Router (routes.tsx, paths), providers, layouts, error/404 pages
  services/             Data-access layer (the only way UI reaches data)
    types.ts            Domain models + business constants (48h TTL, 3-5 photos...)
    interfaces.ts       AuthService, CircleService, InvitationService, SettingsService, AccountService
    errors.ts           ServiceError + stable codes
    demo.ts             Demo credentials / seeded person_ids (mock only)
    container.ts        Picks the adapter from VITE_DATA_ADAPTER (the only file that knows)
    mock/               localStorage adapter (phases 1-4)
    supabase/           Supabase adapter (VITE_DATA_ADAPTER=supabase), same interfaces
  features/<name>/      auth, live, circle, invite, join, settings
    components/         Screens + feature components
    hooks/              Feature hooks (useWhepPlayer, useAiEvents... in live)
    api/                TanStack Query options/hooks calling useServices()
    types.ts            Feature types (re-export domain types when needed)
  shared/
    ui/                 Design-system components (Button, Card, Page, StatusBadge...)
    i18n/               fr.ts (ALL strings) + useT()
    config/env.ts       Typed env (the only place reading import.meta.env)
    lib/                Pure utilities (storage, id, cn)
    hooks/              Cross-feature hooks
  test/                 Vitest setup + renderApp() helper
```

### Data layer rules

- UI code (`app/`, `features/`, `shared/`) gets data **only** through `useServices()` or the
  feature `api/` hooks. Importing `@/services/mock*` or `@/services/supabase*` from UI code is
  a lint error.
- Service methods that map to a backend RPC are named after it: `createInvitation` →
  `create_invitation`, `getInvitation` → `get_invitation`, `acceptInvitation` →
  `accept_invitation`, `revokeMember` → `revoke_member`, `revokeConsent` → `revoke_consent`,
  `deleteMyAccount` → `delete_my_account`. Signatures are **provisional** until
  `DATABASE_TEAM_BRIEF.md` is final.
- Adapters throw `ServiceError(code)`. The UI shows `t.errors.service[code]`, never raw
  backend messages. Adding a code means adding its French message.
- **Supabase adapter** (`services/supabase/`, `VITE_DATA_ADAPTER=supabase` + `VITE_SUPABASE_URL`
  - `VITE_SUPABASE_ANON_KEY`): RPC names/payloads from `../supabase/API.md` (backend = source of
    truth, no schema change). `CircleMember.id` = `circle_members.id` = AI `person_id`; colour =
    `defaultSignatureColor(id)`; settings in `profiles.settings`; revoked members hidden.
    `get_invitation` `{valid:false}` -> `invitation_expired`. Sign-up without session (email
    confirmation on) -> `email_not_confirmed`. `acceptInvitation` returns `faceTicket` /
    `voiceTicket` (memory only). `CONSENT_VERSION` must equal the backend's supported version
    (`2026-12-12.v1`, tested).
- Mock rules mirror the backend: invitations are single-use, expire after 48h, `expired` is
  derived (never stored); photos are counted, never stored.

### Server state, auth and routing

- TanStack Query owns server state. Query keys live next to their hooks in `features/*/api/`
  (e.g. `sessionKey = ['auth', 'session']`).
- Session: `sessionQueryOptions` is shared by route loaders (`ensureQueryData`) and components
  (`useSession`). `AuthSync` (app/providers.tsx) mirrors `onAuthStateChange` into the cache.
  Sign-out clears the whole query cache.
- Guards are **loaders** (`requireAuth`, `guestOnly` in `app/routes.tsx`): a protected screen
  never renders without a session. `?next=` is validated (`useSafeNext`, same-origin only).
- Every screen is a lazy route. Use `paths` from `shared/config/paths.ts`, never hardcode routes.
- The Live screen is `/camera`, **not** `/live`: `/live/*` belongs to MediaMTX (WHEP) on the
  same origin. App routes must never start with `/live/` or `/ai/`.

### Live session: video, AI events, speech

- **One session for the whole app:** `LiveSessionProvider` (mounted in `AppLayout`) owns the
  WHEP connection, AI events and announcements, so they keep running while the user switches
  tabs. Screens read it with `useLiveSession()`. "Démarrer" calls `start()` **inside the tap
  handler** (unlocks speech on iOS); a wake lock keeps the screen on while active.
- **Video:** `features/live/lib/whepClient.ts` (framework-agnostic, unit-tested) +
  `useWhepPlayer(enabled, { url })` (React + lifecycle: `online`, foreground, Wi-Fi/4G type
  change, `pagehide`/bfcache). Ported from `../docs/whep-player-reference.html`.
  - `StreamStatus = idle | connecting | waiting | live | reconnecting | error` and
    `failure = camera_offline | network | server | unauthorized | unsupported`.
  - 404 → `waiting` (camera not publishing), polled every 2 s. Other failures → backoff
    1 s → 10 s with jitter. 401/403 and no-WebRTC are fatal (no loop) until `retry()`.
  - ICE `disconnected` gets a 3 s grace period; a stall watchdog (`getStats`, no new video
    bytes for 8 s) forces a reconnect; the WHEP session is `DELETE`d on teardown.
  - Video only (`recvonly`), always muted: the camera audio is for the AI server.
- **AI events:** `useAiEvents({ enabled, onEvent, personIds })` → `AiEventsClient`
  (WebSocket on `env.aiWsUrl`, auto-reconnect 1 s → 30 s). Messages are validated by
  `parseAiMessage` (one event or an array; invalid items dropped).
  `AiEvent = { type: 'face' | 'voice', person_id, confidence, time, bbox? }`: opaque
  `person_id` only, no events for "Unknown". The socket also sends `tracks` messages
  (`AiTracksMessage`, all faces in view, ~5/s), parsed by `parseAiTracks` and delivered to
  `onTracks`. Contract and server: `../ai-service/README.md`.
- **Recognition rule:** `resolveEvent` drops events below `MIN_CONFIDENCE[sensitivity]`
  (provisional; scale: 0.5 = at the server threshold, 1.0 = similarity >= 0.75) and
  person_ids not in the circle. A wrong name is worse than none.
- **Speech:** `getSpeech()` (shared/speech) wraps `speechSynthesis` (fr-FR voice, max 2
  queued utterances, no-op if unsupported). `createAnnouncer` applies a per-person cooldown
  (`settings.cooldownSeconds`); `settings.audioEnabled` gates it. Spoken text = `announcementText` (`lib/announcement.ts`)
  by `settings.announceProfile`: discreet (name), normal (+ relationship, default), assisted
  (+ first memo note).
  Autoplay policy: speech needs one tap per page load. `/camera` shows "Activer le son"
  while `!isUnlocked()` (and audio is enabled): `enableSound()` speaks "Son activé", saves
  `audioEnabled`, starts the live. A `not-allowed` speech error locks it again.
- **Live screen (`/camera`) is full screen:** video `object-cover` on 100dvh, with only a status
  pill and the floating nav on top (announcements on/off: Settings). No picture → `LiveStatePanel` (glass message
  on the pastel background; "Démarrer" while stopped).
- **Face overlay:** `FaceOverlay` (DOM boxes + glass labels, `aria-live` for new names) maps
  normalized `Detection.bbox` (0..1 of the native frame) through `coverTransform` /
  `toScreenBox` (`lib/faceDetections.ts`, unit-tested). Live data: `LiveSessionProvider`
  keeps the last `tracks` message (cleared after 1.5 s without one) and maps it with
  `tracksToDetections` (known = circle name + colour, a person_id outside the circle =
  unknown, pending = faint box without label) into `session.faces`; `useFaceDetections`
  returns it, or the DEV mock with `?mock=1`.
- **Voice:** an accepted `voice` event shows a `VoiceToasts` toast ("🎙 X parle" + relationship,
  max 2 stacked, ~4.5 s, `aria-live` polite, static under reduced motion) even if the person
  is not in view. Face and voice of the same person within 5 s (`lib/voiceMatch.ts`) add a
  "visage + voix" badge on the face label for 5 s. Announcements share one cooldown per
  person (announcer key = member id), whatever the source. Home lists `recent` with an
  eye (face) or mic (voice) icon.
- **Dev preview:** `VITE_DEV_PREVIEW=true` (dev only) + a local AI service with
  `DEV_PREVIEW=true`: `/camera` shows `/ai/preview.mjpg` (the webcam the service reads) in an
  `<img>` instead of WHEP, so boxes match the picture. `AI_PROXY_TARGET` points the Vite `/ai`
  proxy at `http://localhost:8000`.
- **Debug panel:** `?debug=1` (dev only, remembered for the tab, `?debug=0` hides it) shows
  `dev/LiveDebugPanel.tsx` on `/camera`: WHEP status, AI socket, messages/s, last message age,
  tracks, last event before filtering (person_id + confidence, `filtré` if rejected), circle
  size, `/ai/health` (stream, face fps, audio chunks/s) and "Tester la voix". It reads
  `session.getDebugStats()` on a timer (no re-render per message). Lazy, behind a literal
  `import.meta.env.DEV`. One-command start: `../scripts/dev.ps1`.
- **Dev mocks:** with `VITE_MOCK_AI_EVENTS=true` in dev, `features/live/dev/mockAiEvents.ts`
  replaces the socket (random event every 10-20 s). `?mock=1` (dev only, remembered for the
  tab, `?mock=0` to stop) turns on `dev/mockFaceDetections.ts` (Sami + an unknown face).
  Both are behind a literal `import.meta.env.DEV` dynamic import: verified absent from
  `dist/`. Keep that pattern for any dev-only code.
- Recognitions are kept in memory only (current 8 s, last 5 recent), never persisted.

### Auth, circle, settings (phase 3)

- **Forms:** native `<form noValidate>` + `validate(values, rules)` from
  `features/auth/lib/validation.ts` (messages from i18n). On submit errors, call
  `focusFirstError` so screen readers read the error. Fields use `TextField` /
  `PasswordField` (show/hide instead of "confirm password"), with the right `autoComplete`,
  `inputMode` and `name`. Server errors are shown with `<Alert>` +
  `t.errors.service[errorCode(err)]`.
- **Sign-in / sign-up / sign-out / account deletion clear the whole query cache:** a user
  never sees cached data from a previous account.
- **Dialogs:** `Dialog` (native `<dialog>` + `showModal()`, shown as a bottom sheet) and
  `ConfirmDialog` for destructive actions (explicit consequences, Cancel always present).
  Mount a form dialog only while open so its state resets. Tests polyfill `showModal` in
  `src/test/setup.ts`.
- **Circle:** `useCircleMembers`, `useRenameMember`, `useRevokeMember` (revoke_member) in
  `features/circle/api/circle.ts`; mutations update the cache, then invalidate.
- **Text size:** `settings.textSize` (normal/large/xlarge = 100/115/130% root font-size,
  `shared/lib/textSize.ts`, applied by `useApplyTextSize` in AppLayout, restored at startup).
  Use rem sizes (`text-[0.9375rem]`), never `text-[15px]`, so text follows the scale.
- French strings use **tu** everywhere.
- **Settings** save instantly (optimistic `useUpdateSettings`, rollback on error); no "Save"
  button. Switches use `role="switch"`, choices use `RadioCardGroup` (native radios).
  `useDeleteAccount` (delete_my_account) lives in `features/settings/api/account.ts`.
- Test helpers: `renderApp(path)` and `signInDemo(user)` in `src/test/renderApp.tsx`.

### Invite and guest flow (phase 4)

- **Invite** (`features/invite`): `useCreateInvitation` (create_invitation). The token lives in
  component state only (never cached or persisted). QR = `qrcode` rendered as an SVG data URL
  in an `<img>` (no innerHTML); share via `navigator.share` when available, plus `CopyField`.
- **Join** (`/join/:token`, public, `features/join`): `JoinPage` drives the steps
  `summary → consent → identity → photos → done` (or `declined`). Invitation problems
  (`not_found`, `invitation_expired|used|revoked`) show a dedicated message.
  - Consent: two explicit, unticked boxes; `CONSENT_VERSION` (lib/consent.ts) is sent with
    `accept_invitation`. **Bump it whenever the consent text changes.**
  - Photos: `useCamera` (front camera; tracks stopped on disable/unmount) +
    `useFrameGuidance` (light + blur on a 160px frame every 400 ms; face count/size/centering
    when the Shape Detection `FaceDetector` exists). Thresholds in `lib/frameQuality.ts` are
    provisional; the enrollment service has the final say. Capture is un-mirrored JPEG.
  - Fallback: native picker (`<input type="file" capture="user">`) when live video is
    unavailable (no https, permission denied). Live camera needs a secure context.
  - Photos are Blobs in memory only (`CapturedPhoto`), object URLs revoked on remove, after
    upload and on unmount. Never write them to storage.
- **Enrollment upload** (`shared/enroll/`, Supabase only): after `accept_invitation`, the
  photos go to `POST /ai/enroll/face` with `faceTicket` (`aiEnrollClient.ts`, multipart,
  no cookies). A 422 `not_enough_good_photos` flags refused photos (red ring + reason) and
  the guest retakes with the **same ticket** (quality is checked before the ticket is
  consumed; accept is not called again). Optional voice (third consent box) →
  `voice` step: `VoiceEnrollment` + `useVoiceRecorder` (MediaRecorder, 15 s, memory only) →
  `/ai/enroll/voice` with `voiceTicket`. Settings → "Enregistrer ma voix" uses
  `account.createWearerTicket()` (`create_wearer_ticket`). Mock adapter: no tickets, no upload.
- **Revoke** (`/revoke`, public): the guest's code travels in the URL **#fragment** (never
  sent to servers or logs) and is removed from the address bar after success.
- `paths` (incl. `join(token)`, `revoke(code)`) lives in `shared/config/paths.ts`.
- **Mock limitation:** the mock adapter is per-browser localStorage. A join link only works
  in the same browser profile that created it (not on another phone) until Supabase.

### PWA (phase 5)

- `vite-plugin-pwa` (config in `vite.config.ts`): `registerType: 'prompt'`. `UpdatePrompt`
  (`app/pwa`, rendered from `main.tsx` only) asks before activating a new version: never
  auto-reload during a live session. Installed apps check for updates hourly.
- **Service worker = app shell only** (`globPatterns`), `navigateFallback` to `index.html`,
  `/live/` and `/ai/` denylisted, **no `runtimeCaching`** (privacy: no API data, photos or
  media in caches). Keep it that way; Supabase calls must stay network-only.
- Icons: generated from `public/logo.svg` by `npm run icons` (`pwa-assets.config.ts`);
  commit the generated PNG/ICO.
- Install: `shared/pwa/installPrompt.ts` captures `beforeinstallprompt` at startup (imported
  by `main.tsx`); Settings → Application shows the button, or iOS instructions.
- `OfflineBanner` (RootLayout) uses `useOnlineStatus`.
- Production build has no inline scripts: the CSP in `docs/DEPLOY.md` relies on that
  (`script-src 'self'`). Do not add inline `<script>` to `index.html`.
- **Accessibility tests:** `expectNoA11yViolations()` (`src/test/axe.ts`, axe-core,
  WCAG 2.2 AA; contrast off in jsdom). Every new screen gets a case in `app/a11y.test.tsx`.

## Conventions

- **Strings:** French, all in `shared/i18n/fr.ts`, read with `useT()` (or `t` outside React).
  No literal user-facing text in components. Interpolation = functions in the dictionary.
- **Screens:** wrap in `<Page title=…>`. It sets `document.title` and focuses the `h1` after
  navigation (screen readers).
- **Accessibility:** touch targets ≥ 48px (`Button` md), primary actions 64px (`size="lg"`);
  status = text + colour, never colour alone; every icon-only control has an `aria-label`;
  navigation is a link (`ButtonLink`), actions are buttons; respect `prefers-reduced-motion`;
  primary actions reachable by the thumb (bottom of the screen).
- **Styling:** Tailwind utilities with the design tokens (`bg-surface`, `text-ink`,
  `text-ink-muted`, `bg-accent`, `text-danger`...). Add tokens to `@theme`, not hex values in
  components. Join classes with `cn()`.
- **Components:** named exports, one component per file (react-refresh rule); non-component
  helpers in `.ts` files.
- **Imports:** `@/` alias for anything outside the current feature; `import type` for types.
- **Env:** read only through `shared/config/env.ts`. `VITE_*` values are public (bundled):
  never put a secret there. `.env` is git-ignored; document new vars in `.env.example`.
- **Tests:** next to the code (`*.test.ts(x)`). UI tests go through `renderApp(path)`
  (real routes, in-memory instant mock backend). Query by role and accessible name.

## Privacy (non-negotiable)

- No photos or audio persisted client-side (no localStorage/IndexedDB/cache). Capture →
  upload for enrollment → discard. The service worker (phase 5) must not cache media or API
  responses with personal data.
- Never log embeddings, person names with confidence scores, or tokens.
- Only the user's own consented circle is ever queried or displayed.
- Invitation tokens are 256-bit random (`randomToken()`), single-use, 48h.

## Dev proxy and deployment

- Dev: Vite proxies `^/live/` and `^/ai/` (WebSocket) to `DEV_PROXY_TARGET`
  (default https://faceview.duckdns.org), so relative URLs behave as in production.
  WebRTC media itself goes directly to the server (UDP/TCP 8189).
  Some networks (DNS filters such as Fortinet) block `duckdns.org`: the proxy then reaches a
  block page, not the server. Test from a network that allows it (e.g. a phone 4G hotspot).
- Prod: `npm run build`, copy `dist/` to `/var/www/faceconnect/` on the server. Caddy serves
  it on the same origin as `/live` and `/ai`. **SPA fallback required** (deep links such as
  `/join/<token>` must load `index.html`). Caddyfile:

```caddy
faceview.duckdns.org {
  handle /live/* {
    reverse_proxy localhost:8889
  }
  # handle /ai/* { reverse_proxy localhost:8000 }   # when the AI service exists
  handle {
    root * /var/www/faceconnect
    try_files {path} /index.html
    file_server
  }
}
```

Then `sudo systemctl reload caddy`. Full procedure (backup, cache headers, CSP, rollback): `../docs/DEPLOY.md`.

## Phases

1. ✅ Scaffold, tooling, structure, router, layout/nav, mock services, this file
2. ✅ Live page (`useWhepPlayer` on the real stream) + `useAiEvents` + speech service
3. ✅ Auth + Circle + Settings on the mock adapter
4. ✅ Invite (QR, share link) + Join guest flow (consent, camera capture)
5. ✅ PWA (manifest, service worker, icons), tests, build + deploy guide

Work one phase at a time and stop for validation after each.
