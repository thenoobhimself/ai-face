import { useState } from 'react'
import { useNavigate } from 'react-router'
import { useSession, useSignOut } from '@/features/auth/api/session'
import { errorCode, type Sensitivity } from '@/services'
import { paths } from '@/shared/config/paths'
import { useT } from '@/shared/i18n'
import { promptInstall, useInstallState } from '@/shared/pwa/installPrompt'
import { getSpeech } from '@/shared/speech'
import { Alert, Button, Card, ConfirmDialog, Page, RadioCardGroup, Switch } from '@/shared/ui'
import { useDeleteAccount } from '../api/account'
import { useSettings, useUpdateSettings } from '../api/settings'
import { WearerVoiceDialog } from './WearerVoiceDialog'

const SENSITIVITIES: readonly Sensitivity[] = ['low', 'medium', 'high']
const COOLDOWNS = [30, 60, 120, 300] as const

export function SettingsPage() {
  const t = useT()
  const navigate = useNavigate()
  const { data: session } = useSession()
  const { settings } = useSettings()
  const update = useUpdateSettings()
  const signOut = useSignOut()
  const deleteAccount = useDeleteAccount()
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [recordingVoice, setRecordingVoice] = useState(false)
  const speech = getSpeech()
  const install = useInstallState()

  const toLogin = () => void navigate(paths.login, { replace: true })

  return (
    <Page title={t.settings.title}>
      {session && (
        <Card aria-labelledby="account-title" className="flex flex-col gap-1">
          <h2 id="account-title" className="text-sm font-semibold text-ink-muted uppercase">
            {t.settings.account}
          </h2>
          <p className="text-lg font-bold">{session.user.displayName}</p>
          <p className="break-all text-ink-muted">{session.user.email}</p>
        </Card>
      )}

      <Card aria-labelledby="audio-title" className="flex flex-col gap-3">
        <h2 id="audio-title" className="text-lg font-bold">
          {t.settings.audioSection}
        </h2>
        <Switch
          label={t.settings.audioLabel}
          hint={speech.supported ? t.settings.audioHint : t.live.speechUnsupported}
          checked={settings.audioEnabled}
          disabled={!speech.supported}
          onChange={(audioEnabled) => {
            if (audioEnabled)
              speech.unlock() // a tap: unlocks automatic announcements
            else speech.cancel()
            update.mutate({ audioEnabled })
          }}
        />
        <Button
          variant="secondary"
          fullWidth
          disabled={!speech.supported}
          onClick={() => {
            speech.unlock() // a tap: also unlocks automatic announcements
            speech.speak(t.settings.testVoiceSample)
          }}
        >
          {t.settings.testVoice}
        </Button>
        <RadioCardGroup
          legend={t.settings.cooldownLegend}
          columns={2}
          value={settings.cooldownSeconds}
          onChange={(cooldownSeconds) => update.mutate({ cooldownSeconds })}
          options={COOLDOWNS.map((s) => ({ value: s, label: t.settings.cooldownOption(s) }))}
        />
      </Card>

      <Card aria-labelledby="wearer-voice-title" className="flex flex-col gap-3">
        <h2 id="wearer-voice-title" className="text-lg font-bold">
          {t.settings.wearerVoiceTitle}
        </h2>
        <p className="text-ink-muted">{t.settings.wearerVoiceHint}</p>
        <Button variant="secondary" fullWidth onClick={() => setRecordingVoice(true)}>
          {t.settings.wearerVoiceButton}
        </Button>
      </Card>
      {recordingVoice && <WearerVoiceDialog onClose={() => setRecordingVoice(false)} />}

      <Card aria-labelledby="recognition-title" className="flex flex-col gap-3">
        <h2 id="recognition-title" className="text-lg font-bold">
          {t.settings.sensitivitySection}
        </h2>
        <RadioCardGroup
          legend={t.settings.sensitivityLegend}
          value={settings.sensitivity}
          onChange={(sensitivity) => update.mutate({ sensitivity })}
          options={SENSITIVITIES.map((s) => ({
            value: s,
            label: t.settings.sensitivity[s].label,
            hint: t.settings.sensitivity[s].hint,
          }))}
        />
      </Card>

      <Card aria-labelledby="app-title" className="flex flex-col gap-3">
        <h2 id="app-title" className="text-lg font-bold">
          {t.pwa.section}
        </h2>
        {install.installed ? (
          <p className="text-ink-muted">{t.pwa.installed}</p>
        ) : install.canPrompt ? (
          <>
            <p className="text-ink-muted">{t.pwa.installHint}</p>
            <Button fullWidth onClick={() => void promptInstall()}>
              {t.pwa.install}
            </Button>
          </>
        ) : (
          <p className="text-ink-muted">{install.isIos ? t.pwa.iosHint : t.pwa.installHint}</p>
        )}
      </Card>

      {/* Polite confirmation for screen readers after each change */}
      <p role="status" className="sr-only">
        {update.isSuccess ? t.common.saved : ''}
      </p>
      {update.isError && <Alert>{t.settings.saveError}</Alert>}

      <Button
        variant="secondary"
        size="lg"
        fullWidth
        loading={signOut.isPending}
        onClick={() => signOut.mutate(undefined, { onSuccess: toLogin })}
      >
        {t.auth.signOut}
      </Button>

      <Card aria-labelledby="danger-title" className="flex flex-col gap-3 border-danger/60">
        <h2 id="danger-title" className="text-lg font-bold text-danger">
          {t.settings.dangerSection}
        </h2>
        <Button variant="danger" fullWidth onClick={() => setConfirmDelete(true)}>
          {t.settings.deleteAccount}
        </Button>
      </Card>

      <ConfirmDialog
        open={confirmDelete}
        title={t.settings.deleteTitle}
        confirmLabel={t.settings.deleteConfirm}
        danger
        loading={deleteAccount.isPending}
        error={deleteAccount.isError ? t.errors.service[errorCode(deleteAccount.error)] : undefined}
        onConfirm={() => deleteAccount.mutate(undefined, { onSuccess: toLogin })}
        onCancel={() => {
          setConfirmDelete(false)
          deleteAccount.reset()
        }}
      >
        <p>{t.settings.deleteBody}</p>
      </ConfirmDialog>
    </Page>
  )
}
