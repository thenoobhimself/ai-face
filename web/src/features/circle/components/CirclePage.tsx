import { useState } from 'react'
import { errorCode, type CircleMember } from '@/services'
import { paths } from '@/shared/config/paths'
import { useT } from '@/shared/i18n'
import { Alert, Button, ButtonLink, Card, ConfirmDialog, Page, Spinner } from '@/shared/ui'
import { useCircleMembers, useRevokeMember } from '../api/circle'
import { MemberCard } from './MemberCard'
import { RenameDialog } from './RenameDialog'

export function CirclePage() {
  const t = useT()
  const { data: members, isPending, isError, refetch } = useCircleMembers()
  const revoke = useRevokeMember()
  const [renaming, setRenaming] = useState<CircleMember | null>(null)
  const [revoking, setRevoking] = useState<CircleMember | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const closeRevoke = () => {
    setRevoking(null)
    revoke.reset()
  }

  const confirmRevoke = () => {
    if (!revoking) return
    const name = revoking.displayName
    revoke.mutate(revoking.id, {
      onSuccess: () => {
        setRevoking(null)
        setNotice(t.circle.revoked(name))
      },
    })
  }

  return (
    <Page
      title={t.circle.title}
      actions={
        members && members.length > 0 ? (
          <span className="text-ink-muted">{t.circle.memberCount(members.length)}</span>
        ) : undefined
      }
    >
      {notice && <Alert tone="success">{notice}</Alert>}

      {isPending ? (
        <div className="grid place-items-center py-10 text-accent">
          <Spinner size="lg" />
        </div>
      ) : isError ? (
        <Card className="flex flex-col gap-3">
          <Alert>{t.circle.loadError}</Alert>
          <Button onClick={() => void refetch()}>{t.common.retry}</Button>
        </Card>
      ) : members.length === 0 ? (
        <Card className="flex flex-col gap-3 text-center">
          <h2 className="text-xl font-bold">{t.circle.emptyTitle}</h2>
          <p className="text-ink-muted">{t.circle.emptyBody}</p>
          <ButtonLink to={paths.invite} size="lg" fullWidth>
            {t.circle.invite}
          </ButtonLink>
        </Card>
      ) : (
        <>
          <p className="text-ink-muted">{t.circle.intro}</p>
          <ul className="flex flex-col gap-3">
            {members.map((m) => (
              <li key={m.id}>
                <MemberCard
                  member={m}
                  onRename={(member) => {
                    setNotice(null)
                    setRenaming(member)
                  }}
                  onRevoke={(member) => {
                    setNotice(null)
                    setRevoking(member)
                  }}
                />
              </li>
            ))}
          </ul>
          <ButtonLink to={paths.invite} variant="secondary" size="lg" fullWidth>
            {t.circle.invite}
          </ButtonLink>
        </>
      )}

      {renaming && <RenameDialog member={renaming} onClose={() => setRenaming(null)} />}

      <ConfirmDialog
        open={revoking !== null}
        title={revoking ? t.circle.revokeTitle(revoking.displayName) : ''}
        confirmLabel={t.circle.revokeConfirm}
        danger
        loading={revoke.isPending}
        error={revoke.isError ? t.errors.service[errorCode(revoke.error)] : undefined}
        onConfirm={confirmRevoke}
        onCancel={closeRevoke}
      >
        <p>{t.circle.revokeBody}</p>
      </ConfirmDialog>
    </Page>
  )
}
