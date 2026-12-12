import { useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router'
import { errorCode, type Relationship } from '@/services'
import { paths } from '@/shared/config/paths'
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
 * Public guest flow (no account): summary -> consent -> identity -> photos -> done.
 * Photos live in memory only and are dropped right after upload or when leaving.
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
          <StepIndicator step={1} total={3} />
          <ConsentStep
            inviterName={inviter}
            onAccept={() => setStep('identity')}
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
          <StepIndicator step={2} total={3} />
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
          <StepIndicator step={3} total={3} />
          <PhotoStep
            photos={photos}
            onAdd={addPhoto}
            onRemove={removePhoto}
            submitting={accept.isPending}
            error={accept.isError ? t.errors.service[errorCode(accept.error)] : undefined}
            onSubmit={() =>
              accept.mutate(
                {
                  token,
                  displayName: identity.displayName,
                  relationship: identity.relationship as Relationship,
                  consentVersion: CONSENT_VERSION,
                  photos: photos.map((p) => p.blob),
                },
                {
                  onSuccess: (result) => {
                    clearPhotos()
                    setRevokeCode(result.revokeCode)
                    setStep('done')
                  },
                },
              )
            }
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
