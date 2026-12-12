# React and AI/Python integration guide

The backend is deployed on **faceconnect**, reference `jzugnmjgoogfcqwvbpwe`,
Frankfurt. Base URL: `https://jzugnmjgoogfcqwvbpwe.supabase.co`.
No database migration is required to start integrating. Do not reset the project
or run the local seed on the hosted database.

## Files to use

| Team | Start here | Reference |
| --- | --- | --- |
| React / Vite | `supabase/examples/app.js` | `supabase/API.md` |
| AI / Python | `supabase/examples/ai_server.py` and `requirements.txt` | `supabase/API.md` |
| Both | `.env.example` for variable names | `supabase/SECURITY.md`, `TESTING.md` |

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

## RPC quick reference

Exact named parameters, return shapes and errors are documented in `API.md`.

| Caller | RPC | Parameters |
| --- | --- | --- |
| Owner | `create_invitation` | none |
| Guest or signed-in user | `get_invitation` | `token` |
| Guest or signed-in user | `accept_invitation` | `token, display_name, relationship, consent_version, allow_face, allow_voice` |
| AI server only | `validate_enrollment_ticket` | `ticket` |
| AI server only | `save_template` | `owner_id, member_id, is_wearer, modality, model, dim, embedding_enc, quality` |
| AI server only | `get_circle_templates` | `owner_id, modality` |
| Owner | `create_wearer_ticket` | none |
| Owner | `revoke_member` | `member_id` |
| Guest or signed-in user | `revoke_consent` | `revoke_token` |
| Owner | `delete_my_account` | none |

## Shared integration checklist

- Agree the versioned consent text, AI upload endpoint and ciphertext envelope.
- Confirm signup/email delivery and Auth redirect URLs for the actual frontend.
- Add rate limits to the gateway/enrollment service and implement cache invalidation.
- Never persist photos, audio or plaintext embeddings in any DB/text/JSON field.
- Test with synthetic fixtures first. All deployment-review fixtures were removed.
- For backend checks use `npm test` and `npm run check`. Do not run the local SQL
  test suite or seed against production. Remote fixture tests require coordination.
