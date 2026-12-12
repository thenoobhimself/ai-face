/**
 * Upload enrollment media to the AI service (POST /ai/enroll/face | /ai/enroll/voice).
 * Media are Blobs from memory, sent once over HTTPS, never stored by the app.
 * The ticket is single-use (30 min) and never logged: it travels in the form body only.
 * The service checks quality BEFORE consuming the ticket: a 422 can be retried with it.
 */
import { env } from '@/shared/config/env'

export type PhotoReason =
  | 'no_face'
  | 'several_faces'
  | 'too_small'
  | 'not_visible'
  | 'blurry'
  | 'head_turned'
  | 'different_person'
  | 'unreadable'
  | 'other'

export type VoiceReason =
  'too_short' | 'too_noisy' | 'clipping' | 'several_speakers' | 'invalid_audio' | 'other'

export interface PhotoReport {
  /** position in the uploaded list */
  index: number
  ok: boolean
  reasons: PhotoReason[]
}

export type EnrollErrorCode =
  | 'not_enough_good_photos'
  | 'voice_rejected'
  | 'invalid_or_expired_ticket'
  | 'consent_required'
  | 'file_too_large'
  | 'enrollment_disabled'
  | 'network'
  | 'enrollment_failed'

export class AiEnrollError extends Error {
  readonly code: EnrollErrorCode
  readonly photos: PhotoReport[]
  readonly accepted: number
  readonly required: number
  readonly reason: VoiceReason | null

  constructor(
    code: EnrollErrorCode,
    extra: {
      photos?: PhotoReport[]
      accepted?: number
      required?: number
      reason?: VoiceReason | null
    } = {},
  ) {
    super(code)
    this.name = 'AiEnrollError'
    this.code = code
    this.photos = extra.photos ?? []
    this.accepted = extra.accepted ?? 0
    this.required = extra.required ?? 0
    this.reason = extra.reason ?? null
  }
}

const KNOWN_ERRORS: readonly EnrollErrorCode[] = [
  'not_enough_good_photos',
  'voice_rejected',
  'invalid_or_expired_ticket',
  'consent_required',
  'file_too_large',
  'enrollment_disabled',
]
const VOICE_REASONS: readonly VoiceReason[] = [
  'too_short',
  'too_noisy',
  'clipping',
  'several_speakers',
  'invalid_audio',
]

interface ErrorBody {
  error?: string
  detail?: string
  reason?: string
  photos?: PhotoReport[]
  accepted?: number
  required?: number
}

type FetchFn = typeof fetch

async function post(path: string, form: FormData, fetchFn: FetchFn): Promise<unknown> {
  let response: Response
  try {
    response = await fetchFn(`${env.aiEnrollUrl}${path}`, {
      method: 'POST',
      body: form,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
  } catch {
    throw new AiEnrollError('network')
  }
  const body = (await response.json().catch(() => ({}))) as ErrorBody
  if (response.ok) return body
  const raw = body.error ?? body.detail ?? ''
  const code = (KNOWN_ERRORS as readonly string[]).includes(raw)
    ? (raw as EnrollErrorCode)
    : 'enrollment_failed'
  const reason = (VOICE_REASONS as readonly string[]).includes(body.reason ?? '')
    ? (body.reason as VoiceReason)
    : body.reason
      ? 'other'
      : null
  throw new AiEnrollError(code, {
    photos: body.photos ?? [],
    accepted: body.accepted ?? 0,
    required: body.required ?? 0,
    reason,
  })
}

const extensionOf = (blob: Blob) =>
  blob.type.includes('mp4')
    ? 'm4a'
    : blob.type.includes('ogg')
      ? 'ogg'
      : blob.type.includes('wav')
        ? 'wav'
        : 'webm'

/** Face photos (3-5). Resolves with the per-photo report; throws AiEnrollError otherwise. */
export async function enrollFace(
  ticket: string,
  photos: readonly Blob[],
  fetchFn: FetchFn = fetch,
): Promise<{ accepted: number; photos: PhotoReport[] }> {
  const form = new FormData()
  form.append('ticket', ticket)
  photos.forEach((p, i) => form.append('photos', p, `photo-${i + 1}.jpg`))
  const body = (await post('/face', form, fetchFn)) as { accepted: number; photos: PhotoReport[] }
  return { accepted: body.accepted, photos: body.photos }
}

/** One voice recording (~15 s of a single person speaking). */
export async function enrollVoice(
  ticket: string,
  audio: Blob,
  fetchFn: FetchFn = fetch,
): Promise<void> {
  const form = new FormData()
  form.append('ticket', ticket)
  form.append('audio', audio, `voice.${extensionOf(audio)}`)
  await post('/voice', form, fetchFn)
}
