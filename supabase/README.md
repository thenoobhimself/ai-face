# FACEConnect Supabase setup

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

## Integration

Start with [the React and AI/Python integration guide](INTEGRATION.md), then use
[API.md](API.md) for exact RPC parameter and response definitions.

Use `.env.example` as a template for ignored local environment files or configure
a secret manager. React receives only `VITE_SUPABASE_URL` and the public
`VITE_SUPABASE_ANON_KEY`. AI receives `SUPABASE_URL` and the secret
`SUPABASE_SERVICE_ROLE_KEY`. Encryption keys stay separately on the AI server.

Import `examples/app.js` into the React/Vite app after installing
`@supabase/supabase-js` there. Python dependencies:
`pip install -r supabase/examples/requirements.txt`. The Python encryption callback
must come from the AI team; the example does not implement encryption or upload.
Select explicit metadata columns, never `*`, from templates/consents/invitations.

Email/password Auth is configured locally. Remote email delivery, signup policy,
site URL and redirect URLs require a separate production settings check. After
signup, explicitly update profile display_name. This branch does not modify remote
Auth settings or AWS infrastructure.

## Remote operations require explicit user approval

The CLI initialized and linked this repository. Link metadata is ignored. Four
migrations were deployed on 2026-12-12 after user authorization, review and a
successful dry-run. Real API and pg_cron tests passed; all fixtures were removed.
Verify remote migration history, existing schema, project
reference and EU region before an approved deployment. Never reset a shared DB.

```powershell
# Only after deployment approval:
supabase migration list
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
