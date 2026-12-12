# Final backend review and deployment — 2026-12-12

## Scope and target

Reviewed the seven-table implementation against DB.txt and the supplied project
context. Work stays on feature/supabase-backend. No reset, GitHub push, AWS change,
main branch change, production seed or Vault modification was performed.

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
public/private returned no schema errors. See TESTING.md for test boundaries.

The real cron probe used a short-lived 5-second job. It called the real cleanup
function and checked expired fixture removal inside a deliberately rolled-back
subtransaction, then wrote an owner-scoped success marker. This exercised the
worker and cleanup logic without permanently modifying unrelated rows. Its
job_run_details status was succeeded; the temporary job and its run records were
removed. The daily faceconnect-cleanup job remains active at 02:15 GMT/UTC.

After both test passes, all synthetic users and all associated data were deleted.
Final global counts (the project started empty): auth.users=0 and each of the seven
public tables=0. Temporary faceconnect-test-* cron jobs=0, Storage buckets=0.

## Remaining warnings and integration limits

- Ten security-advisor warnings identify intentionally exposed definer RPCs:
  three anon entry points and seven authenticated entry points. Their exact role
  grants and token/owner guards were verified. They implement the required API.
- Auth leaked-password protection is disabled. Supabase documents this option as
  Pro-tier and above; no paid upgrade or unrelated Auth change was performed.
- Accounts were created through the real Auth admin API, confirmed without email,
  and used real password login/JWTs. SMTP delivery, public signup confirmation,
  password reset and OAuth were not tested or reconfigured.
- The production daily cron schedule is installed and inspected; its exact
  overnight firing has not been awaited. A real short-interval worker run passed.
- The exact consent text still needs product approval for 2026-12-12.v1.
- Encryption implementation/key management and AI cache invalidation are the AI
  team's responsibility. The DB cannot prove ciphertext validity or erase a copy
  already loaded into server memory. A service key/database admin remains trusted.
- Retention for revoked consent and the protected video stream remain integration
  decisions documented in SECURITY.md; no raw stream infrastructure was changed.

References: [Supabase definer privileges](https://supabase.com/docs/guides/database/functions),
[RLS](https://supabase.com/docs/guides/database/postgres/row-level-security),
[password protection](https://supabase.com/docs/guides/auth/password-security).
