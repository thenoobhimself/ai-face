# Security review and specification decisions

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
