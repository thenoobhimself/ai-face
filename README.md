# FACEConnect backend

Supabase backend for the FACEConnect hackathon. No UI, AI model or media storage.

Project: `faceconnect` · reference `jzugnmjgoogfcqwvbpwe` · verified region Frankfurt (`eu-central-1`).
Work is on `feature/supabase-backend`. Four migrations deployed with explicit user
authorization on 2026-12-12. Development and delivery stay on this feature branch;
main is not modified or merged.

See [setup](supabase/README.md), [API](supabase/API.md), [ERD](supabase/ERD.md),
[security decisions](supabase/SECURITY.md) and [test results](supabase/TESTING.md).
See [final review and deployment report](supabase/REVIEW.md).
React and AI teams: start with the [simple integration guide](supabase/INTEGRATION.md).

Local verification: `npm ci --ignore-scripts`, `npm test`, `npm run check`.
