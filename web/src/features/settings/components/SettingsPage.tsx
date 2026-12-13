import { useQueryClient } from '@tanstack/react-query'
import { Check, ShieldCheck } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { useSession, useSignOut } from '@/features/auth/api/session'
import { ANNOUNCE_PROFILES, errorCode, TEXT_SIZES, type Sensitivity } from '@/services'
import { paths } from '@/shared/config/paths'
import { useT } from '@/shared/i18n'
import { promptInstall, useInstallState } from '@/shared/pwa/installPrompt'
import { getSpeech } from '@/shared/speech'
import { Alert, Button, Card, ConfirmDialog, Page, RadioCardGroup, Switch } from '@/shared/ui'
import { useDeleteAccount, useWearerVoice, wearerVoiceKey } from '../api/account'
import { useSettings, useUpdateSettings } from '../api/settings'
import { WearerVoiceDialog } from './WearerVoiceDialog'

const SENSITIVITIES: readonly Sensitivity[] = ['low', 'medium', 'high']
const COOLDOWNS = [30, 60, 120, 300] as const

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <Card aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="text-lg font-bold">
        {title}
      </h2>
      {children}
    </Card>
  )
}

/** "✓ Text" status line (icon + word, never colour alone). */
function DoneLine({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-center gap-2 font-semibold text-success">
      <Check aria-hidden className="size-5 shrink-0" strokeWidth={3} />
      {children}
    </p>
  )
}

export function SettingsPage() {
  const t = useT()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: session } = useSession()
  const { settings } = useSettings()
  const update = useUpdateSettings()
  const signOut = useSignOut()
  const deleteAccount = useDeleteAccount()
  const wearerVoice = useWearerVoice()
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [recordingVoice, setRecordingVoice] = useState(false)
  const speech = getSpeech()
  const install = useInstallState()

  const toLogin = () => void navigate(paths.login, { replace: true })
  const closeVoiceDialog = () => {
    setRecordingVoice(false)
    void queryClient.invalidateQueries({ queryKey: wearerVoiceKey })
  }

  return (
    <Page title={t.settings.title}>
      <Section id="audio-title" title={t.settings.audioSection}>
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
          legend={t.settings.profileLegend}
          value={settings.announceProfile}
          onChange={(announceProfile) => update.mutate({ announceProfile })}
          options={ANNOUNCE_PROFILES.map((p) => ({
            value: p,
            label: t.settings.profile[p].label,
            hint: t.settings.profile[p].hint,
          }))}
        />
        <RadioCardGroup
          legend={t.settings.cooldownLegend}
          columns={2}
          value={settings.cooldownSeconds}
          onChange={(cooldownSeconds) => update.mutate({ cooldownSeconds })}
          options={COOLDOWNS.map((s) => ({ value: s, label: t.settings.cooldownOption(s) }))}
        />
      </Section>

      <Section id="recognition-title" title={t.settings.sensitivitySection}>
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
      </Section>

      <Section id="wearer-voice-title" title={t.settings.wearerVoiceTitle}>
        <p className="text-ink-muted">{t.settings.wearerVoiceHint}</p>
        {wearerVoice.data === true ? (
          <>
            <DoneLine>{t.settings.wearerVoiceDone}</DoneLine>
            <Button variant="secondary" fullWidth onClick={() => setRecordingVoice(true)}>
              {t.settings.wearerVoiceRedo}
            </Button>
          </>
        ) : (
          <>
            {wearerVoice.data === false && (
              <p className="font-semibold text-ink-2">{t.settings.wearerVoiceMissing}</p>
            )}
            <Button variant="secondary" fullWidth onClick={() => setRecordingVoice(true)}>
              {t.settings.wearerVoiceButton}
            </Button>
          </>
        )}
      </Section>
      {recordingVoice && <WearerVoiceDialog onClose={closeVoiceDialog} />}

      <Section id="display-title" title={t.settings.displaySection}>
        <RadioCardGroup
          legend={t.settings.textSizeLegend}
          value={settings.textSize}
          onChange={(textSize) => update.mutate({ textSize })}
          options={TEXT_SIZES.map((s) => ({ value: s, label: t.settings.textSize[s] }))}
        />
      </Section>

      <Section id="app-title" title={t.pwa.section}>
        {install.installed ? (
          <DoneLine>{t.pwa.installed}</DoneLine>
        ) : install.canPrompt ? (
          <>
            <p className="text-ink-muted">{t.pwa.installHint}</p>
            <Button fullWidth onClick={() => void promptInstall()}>
              {t.pwa.install}
            </Button>
          </>
        ) : install.isIos ? (
          <>
            <p className="text-ink-muted">{t.pwa.installHint}</p>
            <p className="font-semibold">{t.pwa.iosHint}</p>
          </>
        ) : (
          <>
            <p className="text-ink-muted">{t.pwa.installHint}</p>
            <p className="text-ink-muted">{t.pwa.unavailableHint}</p>
          </>
        )}
      </Section>

      <Section id="privacy-title" title={t.settings.privacySection}>
        <p className="flex items-start gap-3 text-ink-2">
          <ShieldCheck aria-hidden className="mt-0.5 size-6 shrink-0 text-accent" />
          <span>{t.settings.privacyBody}</span>
        </p>
      </Section>

      {/* Polite confirmation for screen readers after each change */}
      <p role="status" className="sr-only">
        {update.isSuccess ? t.common.saved : ''}
      </p>
      {update.isError && <Alert>{t.settings.saveError}</Alert>}

      <Section id="account-title" title={t.settings.account}>
        {session && (
          <div className="flex flex-col gap-1">
            <p className="text-lg font-bold">{session.user.displayName}</p>
            <p className="break-all text-ink-muted">{session.user.email}</p>
          </div>
        )}
        <Button
          variant="secondary"
          fullWidth
          loading={signOut.isPending}
          onClick={() => signOut.mutate(undefined, { onSuccess: toLogin })}
        >
          {t.auth.signOut}
        </Button>
      </Section>

      <section aria-labelledby="danger-title" className="mt-4 flex flex-col gap-3">
        <h2 id="danger-title" className="px-1 text-[0.9375rem] font-semibold text-ink-2">
          {t.settings.dangerSection}
        </h2>
        <Button variant="danger-soft" fullWidth onClick={() => setConfirmDelete(true)}>
          {t.settings.deleteAccount}
        </Button>
      </section>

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
