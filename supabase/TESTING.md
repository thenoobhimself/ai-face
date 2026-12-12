# Verification, security audit and deployment history — 2026-12-12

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

## Local suite

Run `npm ci --ignore-scripts`, `npm test`, `npm run check`.
The portable runner applies the real migrations with PostgreSQL roles and RLS,
using an Auth schema shim and deliberately permissive initial table grants.
Only pg_cron extension installation and scheduling are omitted locally. The real
cleanup body is executed. Separate connections test invitation/ticket consumption
and saving versus revocation. The seed uses random dummy bytes, no real biometrics.

Docker/full local Supabase is not available on this machine. The earlier
`supabase test db` attempt failed with ECONNREFUSED at 127.0.0.1:54322. This local
stack limitation was supplemented with the authorized real hosted integration tests.
Do not execute supabase/tests/rls_tests.sql on production: it temporarily truncates
fixtures inside its rollback transaction and takes table locks. No remote TRUNCATE
or reset was executed during this review.

## Real API suite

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

The first real run passed the substantive API/cron tests but its final negative
test expected only HTTP 400/401/403/404. PostgREST correctly returned 409 / 23503
for an old JWT trying to insert an invitation after profile deletion. Cleanup
succeeded. The expectation was corrected, an orphan-row assertion added, and the
entire suite reran successfully (105 checks). Poll-count changes may slightly
change the assertion total on later runs.

## Remaining boundaries

SMTP/public signup email confirmation, password reset, OAuth and JS/Python SDK
network calls were not tested. API tests use equivalent HTTPS requests directly.
No real media, encryption computation or AI matching/cache integration was tested.
The production 02:15 UTC daily firing has not been awaited; a real short-interval
worker run succeeded, and the daily job is active. Expected SECURITY DEFINER
advisor warnings and the disabled leaked-password protection are explained in
[the security audit below](#security-audit-results) and [the security contract](API.md#security-contract).

## Deployment review archive

The following records describe the authorized deployment on 2026-12-12; counts
and project status are historical observations, not a new remote inspection.

## Scope and target

Reviewed the seven-table implementation against DB.txt and the supplied project
context. Work stays on feature/supabase-backend. During that deployment review, no reset, GitHub push, AWS change,
main branch change, production seed or Vault modification was performed.
The feature branch was subsequently pushed with user authorization; no merge
or main branch modification was performed.

Read-only CLI metadata confirmed faceconnect, jzugnmjgoogfcqwvbpwe, Frankfurt
(eu-central-1), ACTIVE_HEALTHY, PostgreSQL 17.12. Before deployment, public contained
no tables/functions, auth.users had zero users, no custom Auth triggers existed,
and remote migration history was empty. pgcrypto was already in extensions;
pg_cron was available. No conflicting team work was found.

## Findings and corrections

1. Explicitly revoke PUBLIC table grants as well as anon/authenticated grants.
   This closes an inherited-grant risk omitted by the original local Auth shim.
2. Explicitly revoke service_role USAGE on private; it uses the public server RPCs.
3. Test hostile default table grants, every SECURITY DEFINER search path, PUBLIC
   EXECUTE denial, helper schema isolation, cross-owner associations and modality
   consent. Local assertions increased from 56 to 66.
4. Add an explicit remote HTTP integration runner and a read-only deployment
   inspection SQL script. Credentials remain in memory, never stdout or files.
5. Correct a test expectation: PostgREST rejects a deleted account's invitation
   write with HTTP 409 / SQLSTATE 23503. This was a successful denial, not a backend
   access leak. The final test asserts the denial and absence of orphan rows.
6. Validate the resolved temporary directory before recursive test-runner cleanup.

The first two migration files were edited before their first remote deployment;
no already-applied migration was subsequently rewritten.

## Specification comparison

| Area | Review / verification |
| --- | --- |
| Seven tables, relationships, uniqueness | Present; composite member/owner FKs prevent cross-owner template/ticket links |
| Signup/update/audit triggers | Applied; real Auth user creation creates profiles; audit events contain IDs only |
| RLS | Enabled on all seven tables; actual HTTP reads/writes isolate two owners |
| Anonymous access | Direct table reads denied on all seven tables |
| Column privileges | Ciphertext, invitation hashes and revocation hashes hidden from owners |
| SECURITY DEFINER | Explicit grants, fixed public search_path, qualified tables/helpers, no PUBLIC EXECUTE |
| Consent | Explicit version/modalities, at least one modality, owner cannot forge consent/status |
| Invitations/tickets | 256-bit random values, SHA-256 only at rest, expiry, atomic single consumption |
| Enrollment | Validated ticket needed, one save, consent rechecked under lock; wrong owner/modality rejected |
| Recognition | Server RPC returns only the requested owner's eligible circle; bytea roundtrip verified |
| Guest/owner revocation | Both tested; templates/tickets deleted; late save denied |
| Account deletion | Auth plus all seven owner-scoped tables empty; old JWT cannot recreate rows |
| Cleanup | Daily pg_cron job installed; actual worker executed cleanup assertions successfully |
| No media/plaintext biometrics | No media bucket or real biometrics used; dummy random blobs only |
| Secrets | Pattern scan and comparison against actual API keys across Git history/pending diff passed |
| Deliverables | Migrations, local seed, SQL tests, JS/Python examples, API, ERD and setup/security docs present |

## Deployment and results

Executed `supabase db push --remote --dry-run --skip-vault`. It listed only:

- 20261212000100_schema.sql
- 20261212000200_rls.sql
- 20261212000300_functions.sql
- 20261212000400_cron.sql

Under the user's conditional deployment authorization, applied those four with
`supabase db push --remote --skip-vault --yes`. All succeeded. No seed was applied.
Subsequent remote migration history matches all four local versions; final dry-run
returns upToDate=true with no pending migration.

Results: 66 local SQL assertions, three local concurrent scenarios, synthetic seed,
JS/Python syntax checks and 105 final real API assertions passed. Remote db lint on
public/private returned no schema errors. See the test boundaries above.

The real cron probe used a short-lived 5-second job. It called the real cleanup
function and checked expired fixture removal inside a deliberately rolled-back
subtransaction, then wrote an owner-scoped success marker. This exercised the
worker and cleanup logic without permanently modifying unrelated rows. Its
job_run_details status was succeeded; the temporary job and its run records were
removed. The daily faceconnect-cleanup job remains active at 02:15 GMT/UTC.

After both test passes, all synthetic users and all associated data were deleted.
Final global counts (the project started empty): auth.users=0 and each of the seven
public tables=0. Temporary faceconnect-test-* cron jobs=0, Storage buckets=0.

## Security audit results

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

## Outstanding product and integration decisions

The exact consent text still needs product approval for `2026-12-12.v1`.
Agree the authenticated ciphertext envelope, encryption keys/rotation and live AI
cache invalidation before using real biometrics. A service key/database admin
remains trusted; the DB cannot prove ciphertext validity or erase server-memory
copies. Set a retention period for revoked consent. The unauthenticated video
stream described in contexte.docx still needs the infrastructure team's planned
protection; no AWS/stream configuration was changed.

See the [specification decisions](API.md#security-contract) and the
[React/Python setup](README.md) for the complete current integration contract.
