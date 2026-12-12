import { useRegisterSW } from 'virtual:pwa-register/react'
import { useT } from '@/shared/i18n'
import { Button } from '@/shared/ui'

const CHECK_INTERVAL_MS = 60 * 60 * 1000

/**
 * Registers the service worker and asks before activating a new version (never reloads
 * in the middle of a live session). Rendered from main.tsx only, outside tests.
 */
export function UpdatePrompt() {
  const t = useT()
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      // Installed PWAs can stay open for days: look for updates hourly.
      if (registration) setInterval(() => void registration.update(), CHECK_INTERVAL_MS)
    },
  })

  if (!needRefresh) return null

  return (
    <div
      role="alertdialog"
      aria-labelledby="pwa-update-text"
      className="fixed inset-x-3 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-50 mx-auto flex max-w-xl flex-col gap-3 rounded-3xl border-2 border-accent bg-surface p-4 shadow-2xl"
    >
      <p id="pwa-update-text" className="font-semibold">
        {t.pwa.updateAvailable}
      </p>
      <div className="grid grid-cols-2 gap-3">
        <Button variant="secondary" onClick={() => setNeedRefresh(false)}>
          {t.pwa.later}
        </Button>
        <Button onClick={() => void updateServiceWorker(true)}>{t.pwa.reload}</Button>
      </div>
    </div>
  )
}
