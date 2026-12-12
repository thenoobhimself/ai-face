import { useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router'
import { errorCode, type AcceptInvitationResult, type Relationship } from '@/services'
import { paths } from '@/shared/config/paths'
import { AiEnrollError, enrollFace, type PhotoReason } from '@/shared/enroll/aiEnrollClient'
import { VoiceEnrollment } from '@/shared/enroll/VoiceEnrollment'
import { useT } from '@/shared/i18n'
import { formatDateTime } from '@/shared/lib/date'
import { randomId } from '@/shared/lib/id'
import { toAbsoluteUrl } from '@/shared/lib/url'
import { Alert, Button, Card, CopyField, Page, Spinner } from '@/shared/ui'
import { useAcceptInvitation, useInvitationSummary } from '../api/join'
import { CONSENT_VERSION } from '../lib/consent'
import type { CapturedPhoto, JoinStep } from '../types'
import { ConsentStep } from './ConsentStep'
import { IdentityStep, type Identity } from './IdentityStep'
import { PhotoStep } from './PhotoStep'
import { StepIndicator } from './StepIndicator'

const PROBLEM_CODES = [
  'not_found',
  'invitation_expired',
  'invitation_used',
  'invitation_revoked',
] as const
type ProblemCode = (typeof PROBLEM_CODES)[number] | 'generic'

function toProblem(code: string): ProblemCode {
  return (PROBLEM_CODES as readonly string[]).includes(code) ? (code as ProblemCode) : 'generic'
}

/**
 * Public guest flow (no account): summary -> consent -> identity -> photos -> [voice] -> done.
 * Photos and the voice recording live in memory only and are dropped right after upload or
 * when leaving. With Supabase, accept_invitation returns single-use enrollment tickets
 * (memory only) used to upload to the AI service, which checks quality first: refused
 * photos are flagged and retaken with the same ticket.
 */
export function JoinPage() {
  const t = useT()
  const { token = '' } = useParams()
  const summary = useInvitationSummary(token)
  const accept = useAcceptInvitation()

  const [step, setStep] = useState<JoinStep>('summary')
  const [identity, setIdentity] = useState<Identity>({ displayName: '', relationship: null })
  const [photos, setPhotos] = useState<CapturedPhoto[]>([])
  const [revokeCode, setRevokeCode] = useState<string | null>(null)
  const [allowVoice, setAllowVoice] = useState(false)
  const [enrollment, setEnrollment] = useState<AcceptInvitationResult | null>(null)
  const [uploading, setUploading] = useState(false)
  const [enrollError, setEnrollError] = useState<string | null>(null)
  const [rejected, setRejected] = useState<ReadonlyMap<string, readonly PhotoReason[]>>(
    () => new Map(),
  )

  // Revoke every object URL when leaving the page (photos never outlive the flow).
  const photosRef = useRef(photos)
  useEffect(() => {
    photosRef.current = photos
  }, [photos])
  useEffect(() => () => photosRef.current.forEach((p) => URL.revokeObjectURL(p.url)), [])

  const addPhoto = (blob: Blob) =>
    setPhotos((list) => [...list, { id: randomId(), blob, url: URL.createObjectURL(blob) }])
  const removePhoto = (id: string) =>
    setPhotos((list) => {
      const p = list.find((x) => x.id === id)
      if (p) URL.revokeObjectURL(p.url)
      return list.filter((x) => x.id !== id)
    })
  const clearPhotos = () =>
    setPhotos((list) => {
      list.forEach((p) => URL.revokeObjectURL(p.url))
      return []
    })

  if (summary.isPending) {
    return (
      <Page title={t.join.title}>
        <div className="grid place-items-center py-10 text-accent">
          <Spinner size="lg" />
        </div>
      </Page>
    )
  }

  const acceptProblem = accept.isError ? toProblem(errorCode(accept.error)) : null
  const problem: ProblemCode | null = summary.isError
    ? toProblem(errorCode(summary.error))
    : summary.data.status !== 'pending' && step !== 'done'
      ? toProblem(`invitation_${summary.data.status}`)
      : acceptProblem && acceptProblem !== 'generic'
        ? acceptProblem
        : null

  if (problem) {
    return (
      <Page title={t.join.title}>
        <Alert>{t.join.problem[problem]}</Alert>
      </Page>
    )
  }

  const invite = summary.data!
  const inviter = invite.inviterName
  const totalSteps = allowVoice ? 4 : 3

  const submitPhotos = async () => {
    setEnrollError(null)
    setRejected(new Map())
    setUploading(true)
    try {
      // Accept once; a retake after refused photos reuses the same tickets.
      const result =
        enrollment ??
        (await accept.mutateAsync({
          token,
          displayName: identity.displayName,
          relationship: identity.relationship as Relationship,
          consentVersion: CONSENT_VERSION,
          photos: photos.map((p) => p.blob),
          allowVoice,
        }))
      setEnrollment(result)
      setRevokeCode(result.revokeCode)
      if (result.faceTicket) {
        const sent = photos
        try {
          await enrollFace(
            result.faceTicket,
            sent.map((p) => p.blob),
          )
        } catch (e) {
          if (e instanceof AiEnrollError && e.code === 'not_enough_good_photos') {
            const refused = new Map<string, readonly PhotoReason[]>()
            for (const r of e.photos) {
              const photo = sent[r.index]
              if (!r.ok && photo) refused.set(photo.id, r.reasons)
            }
            setRejected(refused)
            setEnrollError(t.join.photos.rejected(e.accepted, e.required))
          } else {
            setEnrollError(e instanceof AiEnrollError ? t.enroll.errors[e.code] : t.errors.generic)
          }
          return
        }
      }
      clearPhotos()
      setStep(result.voiceTicket ? 'voice' : 'done')
    } catch {
      // accept_invitation failed: shown through accept.error
    } finally {
      setUploading(false)
    }
  }

  switch (step) {
    case 'summary':
      return (
        <Page title={t.join.summary.heading(inviter)}>
          <Card className="flex flex-col gap-3">
            <p>{t.join.summary.what}</p>
            <p>{t.join.summary.how}</p>
          </Card>
          <p className="text-sm text-ink-muted">
            {t.join.summary.expires(formatDateTime(invite.expiresAt))}
          </p>
          <Button size="lg" fullWidth onClick={() => setStep('consent')}>
            {t.join.summary.start}
          </Button>
        </Page>
      )

    case 'consent':
      return (
        <Page title={t.join.consent.heading}>
          <StepIndicator step={1} total={totalSteps} />
          <ConsentStep
            inviterName={inviter}
            onAccept={(voice) => {
              setAllowVoice(voice)
              setStep('identity')
            }}
            onDecline={() => setStep('declined')}
          />
        </Page>
      )

    case 'declined':
      return (
        <Page title={t.join.declined.heading}>
          <p className="text-ink-muted">{t.join.declined.body}</p>
        </Page>
      )

    case 'identity':
      return (
        <Page title={t.join.identity.heading}>
          <StepIndicator step={2} total={totalSteps} />
          <IdentityStep
            inviterName={inviter}
            initial={identity}
            onSubmit={(id) => {
              setIdentity(id)
              setStep('photos')
            }}
          />
        </Page>
      )

    case 'photos':
      return (
        <Page title={t.join.photos.heading}>
          <StepIndicator step={3} total={totalSteps} />
          <PhotoStep
            photos={photos}
            onAdd={addPhoto}
            onRemove={removePhoto}
            submitting={uploading}
            rejected={rejected}
            error={
              enrollError ??
              (accept.isError ? t.errors.service[errorCode(accept.error)] : undefined)
            }
            onSubmit={() => void submitPhotos()}
          />
        </Page>
      )

    case 'voice':
      return (
        <Page title={t.join.voice.heading}>
          <StepIndicator step={4} total={totalSteps} />
          <p className="text-ink-muted">{t.join.voice.intro(inviter)}</p>
          <VoiceEnrollment
            getTicket={() => Promise.resolve(enrollment?.voiceTicket ?? '')}
            onDone={() => setStep('done')}
            onSkip={() => setStep('done')}
          />
        </Page>
      )

    case 'done':
      return (
        <Page title={t.join.done.heading(identity.displayName)}>
          <Alert tone="success">{t.join.done.body(inviter)}</Alert>
          {revokeCode && (
            <Card className="flex flex-col gap-3">
              <h2 className="text-lg font-bold">{t.join.done.revokeTitle}</h2>
              <p className="text-ink-muted">{t.join.done.revokeBody}</p>
              <CopyField
                label={t.join.done.revokeLink}
                value={toAbsoluteUrl(paths.revoke(revokeCode))}
                copyLabel={t.invite.copy}
                copiedLabel={t.invite.copied}
              />
            </Card>
          )}
        </Page>
      )
  }
}
