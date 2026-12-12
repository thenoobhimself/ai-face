// Add @supabase/supabase-js to the React application's dependencies.
import { createClient } from '@supabase/supabase-js';
export const db = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY);
async function unwrap(request) {
  const { data, error } = await request;
  if (error) throw error;
  return data;
}
export const signUp = (email, password) => unwrap(db.auth.signUp({ email, password }));
export const signIn = (email, password) => unwrap(db.auth.signInWithPassword({ email, password }));
export const setProfile = (id, display_name, settings = {}) => unwrap(db.from('profiles').update({ display_name, settings }).eq('id', id));
export async function invite() {
  const result = await unwrap(db.rpc('create_invitation'));
  // Do not log this URL. Disable analytics and use Referrer-Policy: no-referrer on /join.
  return { ...result, url: `https://faceview.duckdns.org/join/${result.token}` };
}
export const listCircle = () => unwrap(db.from('circle_members').select('id,display_name,relationship,status,created_at'));
export const listTemplateMetadata = () => unwrap(db.from('biometric_templates').select('id,member_id,is_wearer,modality,model,dim,quality,created_at'));
export const invitationSummary = token => unwrap(db.rpc('get_invitation', { token }));
// Call only after the guest has read the versioned text and explicitly checked each modality.
export const acceptInvitation = (token, display_name, relationship, allow_face, allow_voice) =>
  unwrap(db.rpc('accept_invitation', { token, display_name, relationship, consent_version: '2026-12-12.v1', allow_face, allow_voice }));
export const revokeMember = member_id => unwrap(db.rpc('revoke_member', { member_id }));
export const revokeConsent = revoke_token => unwrap(db.rpc('revoke_consent', { revoke_token }));
export const wearerTicket = () => unwrap(db.rpc('create_wearer_ticket'));
export const deleteAccount = () => unwrap(db.rpc('delete_my_account'));
// Keep tickets in memory; upload media directly to the authenticated HTTPS AI endpoint.
// Never upload biometric media to Supabase Storage. Let the guest save the revocation link privately.
