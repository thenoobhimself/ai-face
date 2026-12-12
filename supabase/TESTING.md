# Verification report — 2026-12-12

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
[the final review](REVIEW.md) and [security notes](SECURITY.md).
