# FACEConnect backend: complete integration handoff

This is the single documentation file for teammates and the AI assistant combining
our Git branches. Read this file before integrating the database backend.
Documentation consolidated on 2026-12-12. Deployment/test results below are historical
records from that date, not a new inspection of the hosted database.

## Contents

- [Handoff and branch integration](#handoff-and-branch-integration)
- [Setup and integration](#setup-and-integration)
- [API contract](#api-contract)
- [Database relationships](#database-relationships)
- [Verification and deployment history](#verification-and-deployment-history)
- [Complete integration examples](#complete-integration-examples)

## Handoff and branch integration

### What this branch delivers

Backend branch: `feature/supabase-backend`. Hosted Supabase project: `faceconnect`,
reference `jzugnmjgoogfcqwvbpwe`, Frankfurt (`eu-central-1`), base URL
`https://jzugnmjgoogfcqwvbpwe.supabase.co`.

Implemented: seven database tables; four SQL migrations; RLS and restricted column
grants; signup, update and audit triggers; ten RPCs for invitations, consent,
enrollment, recognition data access, revocation and account deletion; daily cleanup;
local synthetic seed; SQL/concurrency tests; remote test/inspection tooling; React
and Python integration helpers. Full implementation and verification details follow.

This branch does not implement React screens, an AI HTTP server, models, embedding
computation, encryption, recognition, or AWS/video infrastructure. The hosted
migrations were already applied with authorization. Integrating Git branches does
not require resetting or redeploying that database.

### Repository map

Paths below are relative to the directory containing this README. If the final
repository puts this backend in a subdirectory, adjust paths and working directories.

| Path | Purpose |
| --- | --- |
| `supabase/migrations/20261212000100_schema.sql` | Tables, constraints, indexes, helpers and triggers |
| `supabase/migrations/20261212000200_rls.sql` | RLS, table/column privileges and access policies |
| `supabase/migrations/20261212000300_functions.sql` | Public RPC implementation and grants |
| `supabase/migrations/20261212000400_cron.sql` | Scheduled cleanup |
| `supabase/config.jsonc` | Local Supabase configuration |
| `supabase/seed.sql` | Local-only synthetic fixtures |
| `supabase/tests/rls_tests.sql` | Local SQL verification; never run on production |
| `scripts/test-local.mjs` | Portable PostgreSQL verification runner |
| `scripts/test-remote.py` | Hosted preflight and explicitly enabled fixture tests |
| `scripts/inspect-remote.sql` | Read-only hosted inspection |
| `supabase/examples/app.js` | Frontend Supabase helper |
| `supabase/examples/ai_server.py` | Server-only Python database helper |
| `supabase/examples/requirements.txt` | Python helper dependency |
| `.env.example` | Variable names and placeholders; no credentials |
| `package.json`, `package-lock.json` | Backend verification dependencies and scripts |

### How to combine team branches

1. Obtain each teammate's branch name and handoff file. Only this backend branch
   name is known here; do not invent frontend, AI or infrastructure branch names.
2. Start an integration branch from the agreed shared base and bring in each
   teammate's work. Review conflicts against each component's documented contract.
3. Preserve the four deployed migration files and their version names. Future
   schema changes need a new migration; do not rewrite deployed migrations.
4. Merge frontend dependencies/scripts with the backend verification setup. Do not
   replace a teammate's `package.json`, lockfile, environment template or config
   wholesale. Install `@supabase/supabase-js` in the frontend package and the Python
   dependency in the AI service. Keep service credentials out of frontend builds.
5. Wire the owner Auth/session flow, guest `/join/:token` flow, explicit consent,
   AI enrollment upload, recognition, revocation and account deletion using the
   exact contract below. The helper's QR origin is currently hardcoded to
   `https://faceview.duckdns.org`; confirm it matches the deployed frontend.
6. Agree the AI upload route, request/response format, verified owner identity,
   encryption envelope/key management and live revocation handling with those
   branches. No AI HTTP endpoint is defined by the database backend.
7. Run the local backend checks below and each component's own checks. Exercise
   the combined flows on local/staging synthetic data. Report what was actually
   tested and unresolved dependencies; do not treat historical backend tests as
   proof that the newly combined application works.
8. Review the integrated diff before merging or deploying. This handoff alone does
   not authorize remote migrations, shared-database fixture tests or publication.

## Setup and integration

There is no pgvector or media bucket. Local Supabase Storage is disabled.
Database helpers live in the unexposed `private` schema.

### Local development (Windows / PowerShell)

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

### Integration files

| Team | Start here | Reference |
| --- | --- | --- |
| React / Vite | `supabase/examples/app.js` | [API contract](#api-contract) |
| AI / Python | `supabase/examples/ai_server.py` and `supabase/examples/requirements.txt` | [API contract](#api-contract) |
| Both | [Environment template](.env.example) | [Security contract](#security-contract) and [verification report](#verification-and-deployment-history) |

Examples are integration helpers, not complete screens or an AI HTTP server.
Obtain the keys from the project maintainer through a private channel or the
Supabase project settings. Never send them in Git commits or issue comments.

### React / Vite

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

### AI / Python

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
signup, explicitly update profile display_name.

See [API contract](#api-contract) for the single RPC reference table.

### Shared integration checklist

- Agree the versioned consent text, AI upload endpoint and ciphertext envelope.
- Confirm signup/email delivery and Auth redirect URLs for the actual frontend.
- Add rate limits to the gateway/enrollment service and implement cache invalidation.
- Never persist photos, audio or plaintext embeddings in any DB/text/JSON field.
- Test with synthetic fixtures first. All deployment-review fixtures were removed.
- For backend checks use `npm test` and `npm run check`. Do not run the local SQL
  test suite or seed against production. Remote fixture tests require coordination.

### Remote operations require explicit user approval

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
Do not commit .env files, passwords or service keys.

## API contract

JS: `supabase.rpc(name, params)`. Python: `client.rpc(name, params).execute()`.
Names and argument names below are exact. Custom errors use SQLSTATE `P0001`;
privilege failures `42501`; constraints normal PostgreSQL codes such as `23514`.
SDK examples propagate errors. Guest screens should show generic errors, without
logging request tokens. UUIDs and timestamps are JSON strings, void returns null.
PostgREST maps a foreign-key violation to HTTP 409: for example, using an unexpired
JWT to create an invitation after account deletion fails because its profile no
longer exists. Tests verify that this leaves no rows. Clients should sign out after
account deletion rather than continuing to use their cached session.

| RPC | Role | Parameters | Return | Errors |
| --- | --- | --- | --- | --- |
| `create_invitation` | authenticated | none | `{token,expires_at}` | `authentication_required` |
| `get_invitation` | anon/authenticated | `token: text` | `{valid:false}` or `{valid:true,owner_display_name,expires_at}` | invalid/used/expired returns false |
| `accept_invitation` | anon/authenticated | `token,display_name,relationship,consent_version: text; allow_face,allow_voice: boolean` | `{member_id,face_ticket?,voice_ticket?,revoke_token}` | `invalid_input`, `invalid_or_expired_invitation` |
| `validate_enrollment_ticket` | service_role | `ticket: text` | `{member_id,owner_id,modality}` | `invalid_ticket`, `invalid_or_expired_ticket`, `consent_required` |
| `save_template` | service_role | `owner_id,member_id: uuid; is_wearer: boolean; modality,model: text; dim: integer; embedding_enc: bytea; quality: jsonb={}` | template UUID | `invalid_input`, `consent_required`, `validated_ticket_required`, constraints |
| `get_circle_templates` | service_role | `owner_id: uuid, modality: text` | rows `{member_id,display_name,relationship,model,dim,embedding_enc,is_wearer}` | `invalid_input`, missing owner FK |
| `create_wearer_ticket` | authenticated | none | `{ticket}` | `authentication_required` |
| `revoke_member` | authenticated owner | `member_id: uuid` | void | `member_not_found` |
| `revoke_consent` | anon/authenticated | `revoke_token: text` | void, repeatable while consent exists | `invalid_token` |
| `delete_my_account` | authenticated | none | void | `authentication_required` |

### Invitations and consent

Tokens are 32 random bytes, 43 base64url characters without padding. Only SHA-256
digests are stored. Raw credentials are returned once, never recoverable. Invitation
lifetime: 48 hours. Acceptance is atomic/single-use and creates a pending member,
versioned consent and 30-minute tickets only for permitted modalities.

display_name: trimmed length 1–100; relationship: length 0–100 (use empty string).
At least one modality must be true. Supported consent_version: `2026-12-12.v1`.
The exact consent text is not supplied in the brief: the product team must approve
it before release. Record explicit, unchecked-by-default choices in the UI.

QR: `https://faceview.duckdns.org/join/<token>`. Preserve the revoke_token privately
for the guest before leaving the page. Never put tokens in analytics, proxy logs,
error reports or third-party scripts. Use HTTPS, Referrer-Policy: no-referrer and
remove secret path segments from browser history after reading them. Apply gateway
rate limits to public RPCs and enrollment. Tokens do not prove real-world identity.

### AI enrollment and recognition

Validate a ticket once, then process and encrypt in memory. Validation returns the
authoritative owner/member/modality; do not trust corresponding upload fields.
member_id=null means wearer voice and requires is_wearer=true. All other templates
require a member of the same owner and is_wearer=false. A consumed ticket permits
one save before its original expiry. Failed processing needs a fresh invitation or
wearer ticket. There is no guest ticket-refresh RPC in this specification.

save_template rechecks consent under the same lock as revocation. It consumes one
validated unsaved ticket atomically with insertion. Existing member/modality/model
templates are replaced; other models remain. Wearer voice has one template per
owner total. Face dimension: 512; voice: 192; model length: 1–100. Ciphertext must be
29–65536 bytes. Send bytea as a PostgreSQL hex string (`"\\x" + bytes.hex()`).
quality must be an object containing enrollment metrics only, never embeddings,
media, keys or identity documents. The AI team must agree an authenticated-encryption
envelope containing nonce/tag/key version. The DB cannot prove bytes are encrypted.

get_circle_templates returns only active, currently consented members and the
wearer's voice. Obtain owner_id from a verified user session on the AI server,
never directly from an untrusted request body. service_role bypasses RLS.

Revocation immediately deletes DB templates/tickets and marks the member revoked.
New enrollment after revocation needs a fresh invitation/member. AI must invalidate
live recognition caches immediately or revalidate before recognition: a DB deletion
cannot erase previously downloaded data in server memory. Session-start loading
alone does not provide immediate revocation within a running session.

### Owner table access

RLS permits reads of own profile, circle and audit entries; updates to profile
`display_name,settings` and circle `display_name,relationship`; deletion of own
members, invitations and templates. Security fields are RPC-only writes.

Explicit SELECT columns for invitations: `id,owner_id,expires_at,used_at,created_at`.
Consents: `id,member_id,consent_version,allow_face,allow_voice,accepted_at,revoked_at`.
Templates: all columns except embedding_enc. No direct enrollment_tickets access.
Anon has no direct table access. select('*') fails on tables with restricted columns.
Deleting a template alone does not revoke consent or change active status.

### Audit, deletion and cleanup

Successful RPCs log actions; template writes/deletions use audit triggers. Failed
requests roll back logs. Audit entries contain IDs, actor, action and time only.
delete_my_account deletes Auth and all seven tables by cascade, including its own
audit event: no permanent deletion log remains.

pg_cron runs daily at 02:15 UTC: remove expired invitations/tickets (used and unused)
and pending members older than seven days with no templates. Revoked consent remains
until member/account deletion; production retention period requires a team decision.

### Security contract

| Inconsistency / gap | Decision |
| --- | --- |
| Context mentions pgvector/storage; DB brief forbids media and uses encrypted bytea | Follow the specific DB brief: no pgvector or media buckets |
| Stockholm suggested, existing project Frankfurt | Frankfurt (`eu-central-1`) verified through CLI project metadata; PostgreSQL 17.12 |
| Tickets require member_id but wearer has no circle member | Nullable member_id, add owner_id, composite FK; null only for voice |
| Broad owner CRUD could forge consent / reactivate a member | Restrict column grants; security-sensitive writes only through RPCs |
| No actual consent text/version supplied | Provisional accepted version 2026-12-12.v1; product must approve text |
| Validation and saving separate | One consumed ticket authorizes one save; consent rechecked under lock |
| Delete account leaves zero rows but must log deletion | Event written then cascaded away with all audit data |
| Session-start loading versus immediate revocation | DB deletes immediately; AI must invalidate caches or recheck |
| Retention undefined | Keep revoked consent until member/account deletion; production policy pending |
| Cleanup says unused expired tokens | Remove all expired tokens, including used tokens, to minimize retention |

All seven tables enable RLS. Anon has no table privileges. Owners cannot select
ciphertext or token hashes. Raw credentials are never stored. Public SECURITY
DEFINER RPCs set search_path=public, qualify private/extension calls, and restrict
EXECUTE explicitly. Private helpers are unexposed and unavailable to client roles.
Untrusted roles cannot CREATE in public. Composite FKs prevent cross-owner links.

service_role is trusted and bypasses RLS, including via direct table access.
Protect it server-side. A compromised service key or database administrator can
bypass consent workflows. Prefer RPCs over direct writes. Encryption keys must
remain separate from Supabase and its service key. DB length/type checks cannot
prove encryption or prevent a trusted writer from abusing text/JSON fields.
Never store raw media or plaintext embeddings in any field; configure AI upload
handlers without body logging or temporary-file persistence.

Before release: approve versioned consent text; agree authenticated ciphertext
format/key rotation; verify remote Auth settings, gateway rate limits
and live cache invalidation. These are integration requirements outside the SQL
backend. The unauthenticated stream described in contexte.docx still needs the
infrastructure team's planned protection; no AWS services were changed here.

References: [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security),
[database functions](https://supabase.com/docs/guides/database/functions).

For the deployed ACL inspection, advisor findings and historical verification, see [security audit results](#security-audit-results).

## Database relationships

```mermaid
erDiagram
    AUTH_USERS ||--|| PROFILES : signup
    PROFILES ||--o{ INVITATIONS : creates
    PROFILES ||--o{ CIRCLE_MEMBERS : owns
    CIRCLE_MEMBERS ||--|| CONSENTS : records
    PROFILES ||--o{ ENROLLMENT_TICKETS : authorizes
    CIRCLE_MEMBERS o|--o{ ENROLLMENT_TICKETS : enrolls
    PROFILES ||--o{ BIOMETRIC_TEMPLATES : owns
    CIRCLE_MEMBERS o|--o{ BIOMETRIC_TEMPLATES : identifies
    PROFILES ||--o{ AUDIT_LOG : records
    PROFILES {
        uuid id PK,FK
        text display_name
        jsonb settings
    }
    INVITATIONS {
        uuid id PK
        uuid owner_id FK
        text token_hash UK
        timestamptz expires_at
        timestamptz used_at
    }
    CIRCLE_MEMBERS {
        uuid id PK
        uuid owner_id FK
        text display_name
        text relationship
        text status
    }
    CONSENTS {
        uuid id PK
        uuid member_id FK,UK
        text consent_version
        boolean allow_face
        boolean allow_voice
        text revoke_token_hash UK
        timestamptz revoked_at
    }
    ENROLLMENT_TICKETS {
        uuid id PK
        uuid owner_id FK
        uuid member_id FK
        text modality
        text ticket_hash UK
        timestamptz used_at
        timestamptz saved_at
    }
    BIOMETRIC_TEMPLATES {
        uuid id PK
        uuid owner_id FK
        uuid member_id FK
        boolean is_wearer
        text modality
        text model
        int dim
        bytea embedding_enc
        jsonb quality
    }
    AUDIT_LOG {
        uuid id PK
        uuid owner_id FK
        text actor
        text action
        uuid target_id
    }
```

All ownership/member foreign keys cascade on deletion. Tickets/templates use
composite `(member_id,owner_id)` references. NULL member is reserved for wearer
voice. Partial unique indexes enforce one template per member/modality/model and
one wearer voice template per owner. See migration files for every timestamp/check.

## Verification and deployment history

| Check | Actual result |
| --- | --- |
| `npm test` | PASS: 66 SQL assertions, three concurrent scenarios, synthetic seed |
| Local engine | PostgreSQL 17.12, same major/minor as remote |
| `npm run check` | PASS: JavaScript syntax and Python compilation |
| Remote project preflight | faceconnect / jzugnmjgoogfcqwvbpwe, Frankfurt, empty schema/history before deployment |
| Remote push dry-run | PASS: exactly four migrations; no seed, roles or Vault change |
| Remote migration application | PASS: all four applied and history synchronized |
| Real HTTP integration suite | PASS: 105 checks on final run, all fixtures removed |
| Remote SQL lint, public/private | PASS: no schema errors |
| Actual pg_cron worker | PASS: cleanup assertions and job_run_details=succeeded |
| Final remote inspection | All seven tables RLS; actual RPC grants correct; no PUBLIC function EXECUTE |
| Ciphertext access | anon=false, authenticated=false, service_role=true |
| Final cleanup | Auth users=0, every public table=0, temporary cron jobs=0, Storage buckets=0 |
| Final push dry-run | upToDate=true, no pending migration |
| Secret checks | No key-pattern match; actual API keys absent from Git history/pending diff |

### Local suite

Run `npm ci --ignore-scripts`, `npm test`, `npm run check`.
The portable runner applies the real migrations with PostgreSQL roles and RLS,
using an Auth schema shim and deliberately permissive initial table grants.
Only pg_cron extension installation and scheduling are omitted locally. The real
cleanup body is executed. Separate connections test invitation/ticket consumption
and saving versus revocation. The seed uses random dummy bytes, no real biometrics.

The original local run used portable PostgreSQL rather than the full Docker
Supabase stack. Hosted HTTP tests supplemented it. Never run
`supabase/tests/rls_tests.sql` against production: it uses transactional TRUNCATE
and table locks for local isolation.

### Real API suite

Run only with explicit authorization; default is a read-only preflight:

```powershell
python scripts/test-remote.py --cli <path-to-supabase.exe> --project-ref jzugnmjgoogfcqwvbpwe
# Creates/removes synthetic users and a temporary cron job:
python scripts/test-remote.py --cli <path-to-supabase.exe> --project-ref jzugnmjgoogfcqwvbpwe --execute
```

Uses real Auth admin user creation without sending emails, password login and JWTs,
PostgREST table requests, column privileges, owner isolation, all ten RPCs, guest
and owner revocation, one-time/expired credentials, cross-owner/modality/dimension
denials, bytea serialization, wearer enrollment and account deletion. Expiry DML
is scoped to test owner IDs. A temporary real cron worker checks the cleanup body
within a deliberately rolled-back subtransaction. No credentials leave process
memory or appear in output. `finally` removes users/job/run details and checks all
owner-scoped table counts. Read-only final SQL: scripts/inspect-remote.sql.

### Remaining boundaries

SMTP/public signup email confirmation, password reset, OAuth and JS/Python SDK
network calls were not tested. API tests use equivalent HTTPS requests directly.
No real media, encryption computation or AI matching/cache integration was tested.
The production 02:15 UTC daily firing has not been awaited; a real short-interval
worker run succeeded, and the daily job is active. Expected SECURITY DEFINER
advisor warnings and the disabled leaked-password protection are explained in
[the security audit below](#security-audit-results) and [the security contract](#security-contract).

### Deployment summary

On 2026-12-12, the four migrations listed in the repository map were applied after
an authorized dry-run. No production seed, database reset, AWS change or main
branch modification was performed. Migration history matched the local files and
the final dry-run reported no pending migrations. Synthetic users, table fixtures
and temporary cron jobs were removed. These are historical results.

The review hardened PUBLIC table grants and private-schema isolation, expanded
local security tests, added remote verification tooling, and corrected the
post-deletion HTTP 409 test expectation. No deployed migration was rewritten.

### Security audit results

Before the first deployment, table privileges were hardened to revoke PUBLIC
grants explicitly, and private schema USAGE was also revoked from service_role.
The local runner now starts with deliberately permissive table defaults to prove
the migrations remove inherited PUBLIC/anon/authenticated access. Additional tests
cover all definer search paths, no PUBLIC function EXECUTE, inaccessible helpers,
cross-owner member associations and unconsented modalities.

The actual deployed ACL matrix was inspected after testing. All seven tables use
RLS; only service_role can SELECT ciphertext; anon/authenticated/service_role cannot
use the private schema; PUBLIC has zero EXECUTE grants on project functions. Server
RPCs are executable only by service_role. Owner RPCs require authenticated; the
three guest token RPCs are intentionally available to anon and authenticated.

Supabase security advisors reported ten expected warnings for those deliberately
exposed SECURITY DEFINER grants (three anon and seven authenticated). The caller,
token, consent and ownership checks were tested over real HTTP APIs. Revoking
those grants would break the specified owner/guest flows; the warnings are recorded
rather than hidden. No additional schema error was found by remote db lint.

One Auth configuration warning remains: leaked-password protection is disabled.
Supabase documents that feature as requiring Pro or above; this project was
specified for the free tier. No paid upgrade or Auth configuration change was made.
Reference: [password protection](https://supabase.com/docs/guides/auth/password-security).

### Outstanding product and integration decisions

The exact consent text still needs product approval for `2026-12-12.v1`.
Agree the authenticated ciphertext envelope, encryption keys/rotation and live AI
cache invalidation before using real biometrics. A service key/database admin
remains trusted; the DB cannot prove ciphertext validity or erase server-memory
copies. Set a retention period for revoked consent. The unauthenticated video
stream described in contexte.docx still needs the infrastructure team's planned
protection; no AWS/stream configuration was changed.

See the [specification decisions](#security-contract) and the
[React/Python setup](#setup-and-integration) for the complete current integration contract.

## Complete integration examples

These are helper modules, not complete applications. They are included here so
a teammate or AI can read the integration code without opening another document.
The executable source files remain at the paths shown; keep these excerpts in sync
when changing the helpers.

### app.js

Source: `supabase/examples/app.js`

```javascript
// Add @supabase/supabase-js to the React application's dependencies.
import { createClient } from '@supabase/supabase-js';
export const db = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY);
async function unwrap(request) {
  const { data, error } = await request;
  if (error) throw error;
  return data;
}
export const signUp = (email, password) => unwrap(db.auth.signUp({ email, password }));
export const signIn = (email, password) => unwrap(db.auth.signInWithPassword({ email, password }));
export const setProfile = (id, display_name, settings = {}) => unwrap(db.from('profiles').update({ display_name, settings }).eq('id', id));
export async function invite() {
  const result = await unwrap(db.rpc('create_invitation'));
  // Do not log this URL. Disable analytics and use Referrer-Policy: no-referrer on /join.
  return { ...result, url: `https://faceview.duckdns.org/join/${result.token}` };
}
export const listCircle = () => unwrap(db.from('circle_members').select('id,display_name,relationship,status,created_at'));
export const listTemplateMetadata = () => unwrap(db.from('biometric_templates').select('id,member_id,is_wearer,modality,model,dim,quality,created_at'));
export const invitationSummary = token => unwrap(db.rpc('get_invitation', { token }));
// Call only after the guest has read the versioned text and explicitly checked each modality.
export const acceptInvitation = (token, display_name, relationship, allow_face, allow_voice) =>
  unwrap(db.rpc('accept_invitation', { token, display_name, relationship, consent_version: '2026-12-12.v1', allow_face, allow_voice }));
export const revokeMember = member_id => unwrap(db.rpc('revoke_member', { member_id }));
export const revokeConsent = revoke_token => unwrap(db.rpc('revoke_consent', { revoke_token }));
export const wearerTicket = () => unwrap(db.rpc('create_wearer_ticket'));
export const deleteAccount = () => unwrap(db.rpc('delete_my_account'));
// Keep tickets in memory; upload media directly to the authenticated HTTPS AI endpoint.
// Never upload biometric media to Supabase Storage. Let the guest save the revocation link privately.
```

### ai_server.py

Source: `supabase/examples/ai_server.py`

```python
"""Server-only DB integration; encryption and biometric processing belong to the AI team.

Install: pip install -r supabase/examples/requirements.txt
The process must receive environment variables from its secret manager.
Never log tokens, media, ciphertext, embeddings or service credentials.
"""
import os
from supabase import create_client


def client():
    return create_client(os.environ['SUPABASE_URL'], os.environ['SUPABASE_SERVICE_ROLE_KEY'])


def enroll(ticket: str, model: str, dim: int, encrypt_in_memory):
    """encrypt_in_memory(modality) -> authenticated ciphertext bytes, including nonce/tag.

    The caller supplies a callback that processes the in-memory upload, encrypts the
    embedding with the server-managed key and discards raw media. No crypto here.
    A consumed ticket cannot be retried after failure; request a fresh invitation.
    """
    db = client()
    enrollment = db.rpc('validate_enrollment_ticket', {'ticket': ticket}).execute().data
    encrypted = encrypt_in_memory(enrollment['modality'])
    if not isinstance(encrypted, bytes) or not 29 <= len(encrypted) <= 65536:
        raise ValueError('Expected encrypted bytes with nonce and authentication tag')
    return db.rpc('save_template', {
        'owner_id': enrollment['owner_id'], 'member_id': enrollment['member_id'],
        'is_wearer': enrollment['member_id'] is None,
        'modality': enrollment['modality'], 'model': model, 'dim': dim,
        'embedding_enc': '\\x' + encrypted.hex(), 'quality': {},
    }).execute().data


def load_circle(verified_owner_id: str, modality: str):
    """Owner ID must come from a verified user session, never an untrusted request body.

    Revoke handling: invalidate any AI cache immediately and reload before recognition.
    The DB cannot erase a previously downloaded copy from server memory.
    """
    return client().rpc('get_circle_templates', {
        'owner_id': verified_owner_id, 'modality': modality,
    }).execute().data
```

### requirements.txt

Source: `supabase/examples/requirements.txt`

```text
supabase>=2.0,<3.0
```
