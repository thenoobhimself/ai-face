# FACEConnect backend

Supabase backend for the FACEConnect hackathon. No UI, AI model or media storage.

Project: `faceconnect` · reference `jzugnmjgoogfcqwvbpwe` · verified region Frankfurt (`eu-central-1`).
Work is on `feature/supabase-backend`. Four migrations deployed with explicit user
authorization on 2026-12-12. Development and delivery stay on this feature branch;
main is not modified or merged.

Start with [setup and React/Python integration](README.md).
Use the [API and security contract](API.md), [database diagram](ERD.md)
and [verification and deployment report](TESTING.md) as references.

Local verification (run in `supabase/`): `npm ci --ignore-scripts`, `npm test`, `npm run check`.
