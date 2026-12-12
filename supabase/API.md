# API contract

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

## Invitations and consent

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

## AI enrollment and recognition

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

## Owner table access

RLS permits reads of own profile, circle and audit entries; updates to profile
`display_name,settings` and circle `display_name,relationship`; deletion of own
members, invitations and templates. Security fields are RPC-only writes.

Explicit SELECT columns for invitations: `id,owner_id,expires_at,used_at,created_at`.
Consents: `id,member_id,consent_version,allow_face,allow_voice,accepted_at,revoked_at`.
Templates: all columns except embedding_enc. No direct enrollment_tickets access.
Anon has no direct table access. select('*') fails on tables with restricted columns.
Deleting a template alone does not revoke consent or change active status.

## Audit, deletion and cleanup

Successful RPCs log actions; template writes/deletions use audit triggers. Failed
requests roll back logs. Audit entries contain IDs, actor, action and time only.
delete_my_account deletes Auth and all seven tables by cascade, including its own
audit event: no permanent deletion log remains.

pg_cron runs daily at 02:15 UTC: remove expired invitations/tickets (used and unused)
and pending members older than seven days with no templates. Revoked consent remains
until member/account deletion; production retention period requires a team decision.

## Security contract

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

For the deployed ACL inspection, advisor findings and historical verification, see [TESTING.md](TESTING.md#security-audit-results).
