# Verification report — 2026-12-12

Executed on Windows / PowerShell in the feature branch. No remote deployment,
remote test fixtures or GitHub push was performed.

| Check | Result |
| --- | --- |
| `npm test` | PASS: 56 SQL assertions, 3 concurrent scenarios, synthetic seed |
| Migration application | All table/RLS/RPC SQL and cleanup function applied on PostgreSQL 17.12; also passed on 18.1 |
| RLS and column privileges | Real anon/authenticated/service_role roles tested, with service BYPASSRLS |
| Concurrent invitation consumption | Exactly one successful acceptance across two connections |
| Concurrent ticket consumption | Exactly one successful validation across two connections |
| Save racing guest revocation | No template remains after revocation commits |
| `npm run check` | PASS: JS parse and Python compile |
| Dependency audit at installation | 0 reported vulnerabilities |
| `supabase test db` | BLOCKED: ECONNREFUSED at 127.0.0.1:54322; no full local Supabase stack |
| Docker | Not found in PATH or standard installation directory |
| Remote project metadata (read-only) | faceconnect, linked, ACTIVE_HEALTHY, eu-central-1 (Frankfurt), PostgreSQL 17.12 |

The SQL suite tests signup profile creation, seven protected tables, anonymous
table denial, cross-owner isolation/read/update/delete denial, forbidden security
writes, ciphertext/hash column restrictions, consent-version validation,
allowed-modality tickets, single use and expiry, required ticket validation,
member activation, server circle loading, guest and owner revocation, rejected
late enrollment, wearer voice, expired-token/abandoned-member cleanup and complete
Auth/account cascade deletion. Fixtures run in a transaction and roll back.

Tests use a minimal auth.users/auth.uid/auth.role shim. They validate PostgreSQL
behavior, not actual Supabase login or JWT verification. The local Supabase config
targets PostgreSQL 17; the final portable runner uses 17.12, matching the remote
engine version. The full stack check remains necessary. pg_cron is unavailable
in the portable distribution: the runner omits
only extension installation and scheduling, and executes the actual cleanup body.

Not executed: actual email/password signup and confirmation, PostgREST RPC/bytea
serialization, JS/Python SDK network calls, pg_cron schedule installation/firing,
full-stack `supabase db lint --local`, deployment,
AI encryption/upload/matching or cache invalidation. These require an isolated
Supabase staging stack and the other teams' integration. No real media was used.

Do not run this test file against live users: it temporarily truncates public
fixtures inside its rollback transaction to isolate local seed data. Even though
it rolls back, it takes table locks. Use local or isolated staging only.
