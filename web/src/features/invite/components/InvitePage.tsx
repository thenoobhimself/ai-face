import { useSession } from '@/features/auth/api/session'
import { errorCode } from '@/services'
import { paths } from '@/shared/config/paths'
import { useT } from '@/shared/i18n'
import { formatDateTime } from '@/shared/lib/date'
import { toAbsoluteUrl } from '@/shared/lib/url'
import { Alert, Button, Card, CopyField, Page } from '@/shared/ui'
import { useCreateInvitation } from '../api/invitations'
import { QrCode } from './QrCode'

export function InvitePage() {
  const t = useT()
  const { data: session } = useSession()
  const create = useCreateInvitation()
  const invitation = create.data
  const joinUrl = invitation ? toAbsoluteUrl(paths.join(invitation.token)) : null
  const canShare = typeof navigator.share === 'function'

  const share = async () => {
    if (!joinUrl) return
    try {
      await navigator.share({
        title: t.invite.shareTitle,
        text: t.invite.shareText(session?.user.displayName ?? ''),
        url: joinUrl,
      })
    } catch {
      // user cancelled the share sheet
    }
  }

  return (
    <Page title={t.invite.title}>
      {invitation && joinUrl ? (
        <Card className="flex flex-col gap-4">
          <QrCode value={joinUrl} alt={t.invite.qrAlt} />
          <p className="text-center font-semibold">
            {t.invite.expires(formatDateTime(invitation.expiresAt))}
          </p>
          <p className="text-center text-sm text-ink-muted">{t.invite.singleUse}</p>
          {canShare && (
            <Button size="lg" fullWidth onClick={() => void share()}>
              {t.invite.share}
            </Button>
          )}
          <CopyField
            label={t.invite.linkLabel}
            value={joinUrl}
            copyLabel={t.invite.copy}
            copiedLabel={t.invite.copied}
          />
          <Button
            variant="ghost"
            fullWidth
            loading={create.isPending}
            onClick={() => create.mutate()}
          >
            {t.invite.createAnother}
          </Button>
        </Card>
      ) : (
        <>
          <p className="text-ink-muted">{t.invite.intro}</p>
          <Card>
            <ol className="flex list-decimal flex-col gap-2 pl-5">
              {t.invite.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </Card>
          <Button size="lg" fullWidth loading={create.isPending} onClick={() => create.mutate()}>
            {t.invite.create}
          </Button>
        </>
      )}
      {create.isError && <Alert>{t.errors.service[errorCode(create.error)]}</Alert>}
    </Page>
  )
}
