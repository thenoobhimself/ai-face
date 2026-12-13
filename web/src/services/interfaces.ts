/**
 * Data-access contracts. UI code depends ONLY on these (via useServices()).
 * Each adapter (mock, supabase) implements all of them; swapping adapters must not
 * require any UI change.
 *
 * Methods named after a backend RPC say so: the Supabase adapter maps them 1:1
 * (`supabase.rpc('create_invitation', ...)`). Signatures are PROVISIONAL until
 * DATABASE_TEAM_BRIEF.md is final.
 */
import type {
  AcceptInvitationInput,
  AcceptInvitationResult,
  CircleMember,
  Invitation,
  InvitationSummary,
  MemberUpdate,
  Session,
  UserSettings,
} from './types'

export interface SignInInput {
  email: string
  password: string
}

export interface SignUpInput extends SignInInput {
  displayName: string
}

export interface AuthService {
  getSession(): Promise<Session | null>
  signIn(input: SignInInput): Promise<Session>
  signUp(input: SignUpInput): Promise<Session>
  signOut(): Promise<void>
  /** Returns an unsubscribe function. */
  onAuthStateChange(listener: (session: Session | null) => void): () => void
}

export interface CircleService {
  listMembers(): Promise<CircleMember[]>
  renameMember(memberId: string, displayName: string): Promise<CircleMember>
  /** Name, relationship and private memo notes (owner only). */
  updateMember(memberId: string, patch: MemberUpdate): Promise<CircleMember>
  /** RPC revoke_member: owner removes a person; their embeddings are deleted. */
  revokeMember(memberId: string): Promise<void>
}

export interface InvitationService {
  /** RPC create_invitation: single-use, expires after 48h. */
  createInvitation(): Promise<Invitation>
  /** RPC get_invitation (public, no auth): what the guest sees before consenting. */
  getInvitation(token: string): Promise<InvitationSummary>
  /** RPC accept_invitation (public): consent + enrollment, consumes the token. */
  acceptInvitation(input: AcceptInvitationInput): Promise<AcceptInvitationResult>
  /** RPC revoke_consent (public): the guest withdraws; member + embeddings deleted. */
  revokeConsent(revokeCode: string): Promise<void>
}

export interface SettingsService {
  getSettings(): Promise<UserSettings>
  updateSettings(patch: Partial<UserSettings>): Promise<UserSettings>
}

export interface AccountService {
  /** RPC delete_my_account: deletes the user, circle, embeddings, consents. Signs out. */
  deleteMyAccount(): Promise<void>
  /**
   * RPC create_wearer_ticket: single-use 30-min ticket to enroll the wearer's own voice
   * (POST /ai/enroll/voice), so the app never announces the wearer. Memory only.
   */
  createWearerTicket(): Promise<string>
  /** The wearer's own voice is enrolled (a wearer voice template exists). */
  hasWearerVoice(): Promise<boolean>
}

export interface Services {
  auth: AuthService
  circle: CircleService
  invitations: InvitationService
  settings: SettingsService
  account: AccountService
}
