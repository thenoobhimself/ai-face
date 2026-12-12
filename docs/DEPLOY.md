# FACEConnect web app: build and deploy

How to ship the React PWA (`web/`) to the AWS server, where Caddy serves it on the same
origin as the video stream (`/live/*` → MediaMTX). Commands marked **PC** run in PowerShell
on the Windows dev machine; commands marked **Server** run over SSH on the EC2 instance.

| Item       | Value                                    |
| ---------- | ---------------------------------------- |
| Server     | `ubuntu@51.20.108.254` (EC2, eu-north-1) |
| SSH key    | `C:\Users\Lenovo\Downloads\keyEC2.pem`   |
| Web root   | `/var/www/faceconnect/`                  |
| Caddy      | `/etc/caddy/Caddyfile`                   |
| Public URL | https://faceview.duckdns.org             |

## Before you deploy: read this

- **Deploying replaces the current WHEP test player** (`/var/www/faceconnect/index.html`).
  Step 3 backs it up first.
- **Data is still on the mock adapter** (`VITE_DATA_ADAPTER=mock`): accounts, circle and
  invitations live in each browser's localStorage. On production that means:
  - the live video and the demo account work;
  - an invitation link only works in the browser that created it, so a real guest on
    another phone cannot join yet. The Supabase adapter fixes this.
- **The stream has no authentication yet** (README §7, "Step 0"). Anyone with the URL can
  watch it. Do Step 0 before sharing the link.
- Some networks (for example a Fortinet DNS filter) block `duckdns.org`. If the site does not
  load, test from a phone on 4G before suspecting the deployment.

## 1. Build (PC)

```powershell
cd "e:\D-document\hackathon face\web"
npm ci
npm run lint
npm test
npm run build
```

Check `web\.env` before building: `VITE_*` values are baked into the bundle.
`VITE_MOCK_AI_EVENTS` has no effect in a production build: the mock AI code is not in `dist/`.

`dist\` must contain `index.html`, `sw.js`, `manifest.webmanifest`, the icons and `assets\`.

## 2. Upload (PC)

```powershell
scp -i "C:\Users\Lenovo\Downloads\keyEC2.pem" -r dist ubuntu@51.20.108.254:/tmp/faceconnect-dist
```

## 3. Back up and install (Server)

```bash
ssh -i "C:\Users\Lenovo\Downloads\keyEC2.pem" ubuntu@51.20.108.254
```

```bash
# Back up the current site (first time: this keeps the old WHEP player)
sudo cp -a /var/www/faceconnect /var/www/faceconnect.bak-$(date +%Y%m%d-%H%M)

# Install. No --delete: old hashed files in assets/ stay available to tabs still running
# the previous version (they lazy-load chunks). Clean them up now and then.
sudo rsync -a /tmp/faceconnect-dist/ /var/www/faceconnect/
rm -rf /tmp/faceconnect-dist
ls /var/www/faceconnect
```

## 4. Caddy configuration (Server, first deployment only)

Three things change compared with the current Caddyfile:

1. **SPA fallback** (`try_files {path} /index.html`): deep links such as `/join/<token>`,
   `/camera` or `/revoke` must load the app instead of returning 404.
2. **Caching**: hashed files in `/assets/` are cached forever; everything else (`index.html`,
   `sw.js`, the manifest) is always revalidated, so updates reach users.
3. **Security headers**: CSP, `Referrer-Policy: no-referrer` (invitation tokens are in the
   URL path and must never leak through the `Referer` header), camera allowed for this
   origin only.

```bash
sudo cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.bak-$(date +%Y%m%d-%H%M)
sudo nano /etc/caddy/Caddyfile
```

Replace the content with:

```caddy
faceview.duckdns.org {
	encode zstd gzip

	# Video: MediaMTX WHEP
	handle /live/* {
		reverse_proxy localhost:8889
	}

	# AI events (uncomment when the AI service exists)
	# handle /ai/* {
	# 	reverse_proxy localhost:8000
	# }

	# Web app (SPA)
	handle {
		root * /var/www/faceconnect

		header {
			Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self' wss://faceview.duckdns.org; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
			Referrer-Policy "no-referrer"
			X-Content-Type-Options "nosniff"
			Permissions-Policy "camera=(self), microphone=(), geolocation=(), payment=()"
			Strict-Transport-Security "max-age=31536000"
			-Server
		}

		@assets path /assets/*
		header @assets Cache-Control "public, max-age=31536000, immutable"
		@notAssets not path /assets/*
		header @notAssets Cache-Control "no-cache"

		try_files {path} /index.html
		file_server
	}
}
```

Validate, then reload (reload keeps current connections; restart is not needed):

```bash
sudo caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
sudo systemctl reload caddy
```

When Supabase is added, append its origins to `connect-src`:
`https://<project>.supabase.co wss://<project>.supabase.co`.

## 5. Verify

From the PC (on a network that does not block duckdns.org):

```powershell
curl.exe -sI https://faceview.duckdns.org/join/test | findstr /i "HTTP content-type cache-control"
curl.exe -sI https://faceview.duckdns.org/sw.js | findstr /i "HTTP cache-control"
curl.exe -sI https://faceview.duckdns.org/manifest.webmanifest | findstr /i "HTTP content-type"
```

Expected: `200`, `text/html`, `no-cache` for `/join/test`; `no-cache` for `sw.js`;
`application/manifest+json` for the manifest.

On a phone (4G):

1. Open https://faceview.duckdns.org, sign in with the demo account.
2. Tap Démarrer, start the live stream in DJI Mimo: the badge goes to "En direct".
3. Settings → Application → "Installer FACEConnect" (Android/Chrome), or on iPhone
   Share → "Sur l'écran d'accueil". The app opens full screen from its icon.
4. Open `https://faceview.duckdns.org/join/test` directly: the app shows "Cette invitation
   n'existe pas" (not a server 404). This confirms the SPA fallback.

## 6. Updating

Repeat steps 1–3. There is no need to touch Caddy again. Users with the app open see
"Une nouvelle version de FACEConnect est disponible", with Recharger / Plus tard. The app
never reloads by itself during a live session. Installed apps check for updates hourly.

## 7. Rollback (Server)

```bash
ls -d /var/www/faceconnect.bak-*            # pick a backup
sudo rsync -a --delete /var/www/faceconnect.bak-YYYYMMDD-HHMM/ /var/www/faceconnect/
# Caddy, if needed:
sudo cp /etc/caddy/Caddyfile.bak-YYYYMMDD-HHMM /etc/caddy/Caddyfile && sudo systemctl reload caddy
```

If users are stuck on a broken version because of the service worker, deploy a fixed build
(the new `sw.js` replaces the old one on the next visit). As a last resort, clear the site
data in the browser settings.

## Privacy notes for operators

- The service worker caches only the app shell (hashed JS/CSS/HTML/icons). It has no
  runtime caching, so it never stores API responses, photos, audio or video.
- Do not enable Caddy access logs with full URLs if invitation tokens must stay secret.
  Revoke codes travel in the `#fragment` and never reach the server.
- Keep the server's `.pem` key and any future Supabase `service_role` key out of `web/` and
  out of Git.
