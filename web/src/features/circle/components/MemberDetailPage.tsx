import { ArrowLeft, Check, Eye, Mic, Pencil } from 'lucide-react'
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { errorCode } from '@/services'
import { paths } from '@/shared/config/paths'
import { useT } from '@/shared/i18n'
import { Alert, Avatar, Button, ButtonLink, Card, ConfirmDialog, Page, Spinner } from '@/shared/ui'
import { useCircleMembers, useRevokeMember } from '../api/circle'
import { capitalizeName, categoryOf } from '../lib/categories'
import type { CircleLocationState } from './CirclePage'
import { EditMemberDialog } from './EditMemberDialog'
import { MemberNotes } from './MemberNotes'

export function MemberDetailPage() {
  const t = useT()
  const navigate = useNavigate()
  const { id = '' } = useParams()
  const { data: members, isPending } = useCircleMembers()
  const revoke = useRevokeMember()
  const [editing, setEditing] = useState(false)
  const [removing, setRemoving] = useState(false)
  const member = members?.find((m) => m.id === id)

  const back = (
    <ButtonLink
      to={paths.circle}
      variant="ghost"
      className="-ml-3 self-start"
      icon={<ArrowLeft aria-hidden />}
    >
      {t.circle.back}
    </ButtonLink>
  )

  // also while leaving after a removal (the member is already gone from the cache)
  if (isPending || (!member && revoke.isSuccess)) {
    return (
      <Page title={t.circle.title} hideTitle>
        <div className="grid place-items-center py-10 text-accent">
          <Spinner size="lg" />
        </div>
      </Page>
    )
  }

  if (!member) {
    return (
      <Page title={t.circle.title} eyebrow={back}>
        <Alert>{t.circle.notFound}</Alert>
      </Page>
    )
  }

  const name = capitalizeName(member.displayName)
  // Face enrolled = photos counted by the enrollment (no invented counts)
  const face = member.photoCount > 0
  const voice = member.voiceEnrolled === true

  const confirmRemove = () => {
    revoke.mutate(member.id, {
      onSuccess: () => {
        const state: CircleLocationState = { removed: name }
        void navigate(paths.circle, { replace: true, state })
      },
    })
  }

  return (
    <Page
      title={name}
      eyebrow={
        <div className="flex flex-col gap-3">
          {back}
          <Avatar name={name} color={member.color} size="xl" />
        </div>
      }
      subtitle={
        <>
          {t.relationships[member.relationship]} · {t.circle.category} :{' '}
          {t.circle.categories[categoryOf(member.relationship)]}
        </>
      }
      actions={
        <Button
          variant="glass"
          onClick={() => setEditing(true)}
          aria-label={t.circle.editLabel(name)}
          icon={<Pencil aria-hidden />}
        >
          {t.circle.edit}
        </Button>
      }
    >
      <MemberNotes key={member.id} member={member} />

      <Card className="flex flex-col gap-3">
        <h2 className="text-lg font-bold">{t.circle.recognitionTitle}</h2>
        <ul className="flex flex-col gap-2 text-[1rem]">
          <li className="flex min-h-12 items-center gap-3">
            <Eye aria-hidden className="size-5 text-ink-2" />
            <span className="font-semibold">{t.circle.face}</span>
            {face ? (
              <span className="flex items-center gap-1 text-success">
                <Check aria-hidden className="size-4" />
                {member.photoCount > 0 && t.circle.photoCount(member.photoCount)}
                <span className="sr-only">{t.circle.faceEnrolled}</span>
              </span>
            ) : (
              <span className="text-ink-2">{t.circle.notEnrolled}</span>
            )}
          </li>
          <li className="flex min-h-12 items-center gap-3">
            <Mic aria-hidden className="size-5 text-ink-2" />
            <span className="font-semibold">{t.circle.voice}</span>
            {voice ? (
              <span className="flex items-center gap-1 text-success">
                <Check aria-hidden className="size-4" />
                <span className="sr-only">{t.circle.voiceEnrolled}</span>
              </span>
            ) : (
              <span className="text-ink-2">{t.circle.notEnrolled}</span>
            )}
          </li>
        </ul>
      </Card>

      <div className="mt-4 border-t border-border pt-6">
        <Button variant="danger-soft" size="lg" fullWidth onClick={() => setRemoving(true)}>
          {t.circle.removeCta}
        </Button>
      </div>

      {editing && <EditMemberDialog member={member} onClose={() => setEditing(false)} />}

      <ConfirmDialog
        open={removing}
        title={t.circle.removeTitle(name)}
        confirmLabel={t.circle.removeConfirm}
        danger
        loading={revoke.isPending}
        error={revoke.isError ? t.errors.service[errorCode(revoke.error)] : undefined}
        onConfirm={confirmRemove}
        onCancel={() => {
          setRemoving(false)
          revoke.reset()
        }}
      >
        <p>{t.circle.removeBody(name)}</p>
      </ConfirmDialog>
    </Page>
  )
}
