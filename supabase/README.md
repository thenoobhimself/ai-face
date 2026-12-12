# FACEConnect: setup and integration

Four SQL migrations create seven tables, constraints, indexes, triggers, RLS,
restricted column grants, ten RPCs and daily cleanup. No pgvector or media buckets.
Local Storage is disabled. Helpers live in the unexposed `private` schema.

## Local development (Windows / PowerShell)

Requirements: Node 20+, Python 3.12+, Supabase CLI. Docker Desktop is needed for
the full Supabase stack; portable PostgreSQL tests do not require Docker.

```powershell
npm ci --ignore-scripts
npm test
npm run check
# When Docker is available:
supabase start
supabase db reset --local
supabase test db
supabase db lint --local
```

`npm test` starts an isolated temporary PostgreSQL on loopback port 55439,
applies the migrations except pg_cron installation/scheduling, tests real grants,
RLS and RPCs with an Auth schema shim, checks the seed, then stops/removes the DB.
Port 55439 must be free; run one copy at a time. This does not test Auth/PostgREST.

The local-only seed creates one non-login Auth owner, three synthetic consenting
members and random dummy blobs. There are no real biometrics or passwords. Create
interactive users through Auth. Never push the seed to production.

The backend is deployed on **faceconnect**, reference `jzugnmjgoogfcqwvbpwe`,
Frankfurt. Base URL: `https://jzugnmjgoogfcqwvbpwe.supabase.co`.
No database migration is required to begin integration. The examples are helpers,
not complete screens or an AI HTTP server.

## Integration files

| Team | Start here | Reference |
| --- | --- | --- |
| React / Vite | `supabase/examples/app.js` | `supabase/API.md` |
| AI / Python | `supabase/examples/ai_server.py` and `requirements.txt` | `supabase/API.md` |
| Both | [Environment template](../.env.example) | [Security contract](API.md#security-contract) and [verification report](TESTING.md) |

Examples are integration helpers, not complete screens or an AI HTTP server.
Obtain the keys from the project maintainer through a private channel or the
Supabase project settings. Never send them in Git commits or issue comments.

## React / Vite

Install the client in the **frontend** project:

```powershell
npm install @supabase/supabase-js
```

Copy/adapt `supabase/examples/app.js` into `src/lib/faceconnect.js`. In the frontend
root, create an ignored `.env.local`:

```dotenv
VITE_SUPABASE_URL=https://jzugnmjgoogfcqwvbpwe.supabase.co
VITE_SUPABASE_ANON_KEY=replace-with-public-anon-key
```

Restart Vite after changing environment variables. The anon key is public;
authenticated users are identified by their Auth session and protected by RLS.
**Never put the service_role key or encryption keys in any VITE_ variable.**

The helper exports:

- `signUp(email, password)` and `signIn(email, password)`: real Supabase Auth.
  Signup may require email confirmation; wait for a session before owner actions.
- `setProfile(userId, displayName, settings)`: set the owner's public display name.
- `invite()`: returns `{token, expires_at, url}`. Render a QR code from `url`.
- `invitationSummary(token)`: load the guest invitation summary.
- `acceptInvitation(token, name, relationship, allowFace, allowVoice)`: submit the
  guest's explicit choices; returns member ID, allowed tickets and a revoke token.
- `listCircle()` and `listTemplateMetadata()`: read the signed-in owner's data.
- `revokeMember(memberId)`, `revokeConsent(revokeToken)`, `wearerTicket()` and
  `deleteAccount()`: call the corresponding lifecycle RPCs.

Example in an authenticated screen:

```javascript
import { invite, listCircle, revokeMember } from './lib/faceconnect.js';

const invitation = await invite();
// Render invitation.url as the QR code; never console.log it.
const members = await listCircle();
// Only after the user explicitly asks to revoke this member:
// await revokeMember(members[0].id);
```

Guest flow: `/join/:token` -> invitation summary -> versioned consent screen ->
acceptance -> send the corresponding ticket and in-memory media directly to the
AI team's HTTPS enrollment endpoint. That HTTP endpoint and its request format
still need to be agreed with the AI team; no endpoint is implemented by this DB.
Keep tickets in memory and let the guest privately save their revocation link.
Use `Referrer-Policy: no-referrer` and redact token routes from logs/analytics.

The provisional consent version is `2026-12-12.v1`; product must approve the exact
text. Checkboxes must reflect explicit choices, with at least one modality enabled.
Do not use `select('*')` on invitations, consents or templates: restricted columns
cause permission errors. Use the helper's explicit metadata selections.
After `deleteAccount()`, also call `db.auth.signOut()` and clear local app state.

## AI / Python

From the backend repository root:

```powershell
python -m pip install -r supabase/examples/requirements.txt
```

Provide these variables to the **server process only**, through the deployment's
secret manager or an ignored environment file loaded by your application:

```dotenv
SUPABASE_URL=https://jzugnmjgoogfcqwvbpwe.supabase.co
SUPABASE_SERVICE_ROLE_KEY=replace-on-server-only
```

The example reads `os.environ`; it does not load a .env file automatically.
Encryption key material belongs in a separate server-side secret manager and
must never be stored in Supabase or sent to React. Its format is up to the AI team.

Copy/adapt `ai_server.py` as a module in the Python service. It exposes:

```python
# After copying the helper into your Python application's import path:
from ai_server import enroll, load_circle

# Your callback processes an upload in memory and returns encrypted bytes,
# including the agreed nonce/authentication tag/key-version envelope.
# Do not pass plaintext embeddings to this callback's return value.
template_id = enroll(ticket, "your-face-model", 512, encrypt_in_memory)

# Obtain this ID from a verified owner Auth session, never a request body alone.
templates = load_circle(verified_owner_id, "face")
```

Enrollment order:

1. Receive a guest ticket and media over HTTPS, without body logging or disk files.
2. `validate_enrollment_ticket(ticket)` returns authoritative owner/member/modality
   and consumes the ticket. `enroll()` performs this step itself: do not validate
   a second time before calling that helper.
3. Compute the embedding, encrypt it in memory, discard the raw media, then call
   `save_template`. Use face dimension 512 or voice dimension 192. The helper
   serializes ciphertext as PostgreSQL bytea hex (`\\x...`).
4. At recognition time, load the verified owner's face/voice circle with
   `get_circle_templates`; decrypt only in server memory.

A ticket lasts 30 minutes, validates once and authorizes one save before expiry.
A failed processing attempt needs a fresh invitation (or fresh wearer ticket).
For wearer voice, member_id is null and is_wearer is true; the helper derives this
from the ticket response. Do not choose identity fields from the upload body.

The service key bypasses RLS. Verify the user's JWT through Supabase Auth or
trusted JWT verification before choosing the owner for a recognition session.
Guest upload authorization comes from the ticket, not an arbitrary owner ID.
Never expose service-key-backed generic DB/RPC access through your HTTP server.

**Revocation must affect a running session:** invalidate cached templates promptly
or revalidate eligibility before recognition. Loading only once at session start
is insufficient. Agree the notification/revalidation mechanism with React before
using real biometric data. The DB already deletes templates and tickets on revoke.

Email/password Auth is configured locally. Remote email delivery, signup policy,
site URL and redirect URLs require a separate production settings check. After
signup, explicitly update profile display_name. This documentation reorganization
does not change remote Auth settings or AWS infrastructure.

See [API.md](API.md) for the single RPC reference table.

## Shared integration checklist

- Agree the versioned consent text, AI upload endpoint and ciphertext envelope.
- Confirm signup/email delivery and Auth redirect URLs for the actual frontend.
- Add rate limits to the gateway/enrollment service and implement cache invalidation.
- Never persist photos, audio or plaintext embeddings in any DB/text/JSON field.
- Test with synthetic fixtures first. All deployment-review fixtures were removed.
- For backend checks use `npm test` and `npm run check`. Do not run the local SQL
  test suite or seed against production. Remote fixture tests require coordination.

## Remote operations require explicit user approval

The CLI initialized and linked this repository. Link metadata is ignored. Four
migrations were deployed on 2026-12-12 after user authorization, review and a
successful dry-run. Real API and pg_cron tests passed; all fixtures were removed.
Verify remote migration history, existing schema, project
reference and EU region before an approved deployment. Never reset a shared DB.

```powershell
# Only after deployment approval:
supabase migration list --remote
supabase db push --remote --dry-run --skip-vault
supabase db push --remote --skip-vault
```

With the installed CLI, use `supabase migration list --remote` for remote history;
commands otherwise default to local. Do not include `--include-seed` in production.

The remote test script requires explicit `--execute`, pins the project reference,
creates only its own fixtures, retains keys in memory, and cleans up in `finally`.
Prefer isolated staging for future integration runs; the current project was
verified empty before the authorized deployment and test runs. Never run the local
SQL suite against production: it uses transactional TRUNCATE for local isolation.
GitHub push
requires separate approval. Do not commit .env files, passwords or service keys.

On this machine the CLI was found outside PATH in the npm npx cache under
`@supabase/cli-windows-x64/bin/supabase.exe`; invoke its full path or add that
directory to the session PATH. The installed CLI generates `config.jsonc`.

## Configuration files

All existing configuration files are retained without modification:

| File | Purpose |
| --- | --- |
| [config.jsonc](config.jsonc) | Supabase CLI and local services, PostgreSQL version, migrations and seed paths |
| [package.json](../package.json) | Local verification commands and development dependencies |
| [package-lock.json](../package-lock.json) | Reproducible dependency versions for npm ci |
| [.env.example](../.env.example) | Public frontend and private server variable names, without credentials |
| [Root .gitignore](../.gitignore) and [Supabase .gitignore](.gitignore) | Exclude secrets, local CLI state and generated files; both retained |
| [Python requirements](examples/requirements.txt) | Dependencies for the AI integration example |

For the exact ten RPC signatures, permissions, lifecycle rules and security
decisions, use [API.md](API.md). See [ERD.md](ERD.md) for relationships and
[TESTING.md](TESTING.md) for verification, deployment history and outstanding work.
