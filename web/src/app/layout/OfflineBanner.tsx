import { useOnlineStatus } from '@/shared/hooks/useOnlineStatus'
import { useT } from '@/shared/i18n'

export function OfflineBanner() {
  const t = useT()
  const online = useOnlineStatus()
  if (online) return null
  return (
    <div
      role="status"
      className="sticky top-0 z-50 bg-sig-amber-soft px-4 py-3 pt-[calc(0.75rem+env(safe-area-inset-top))] text-center text-[0.9375rem] font-semibold text-ink"
    >
      {t.pwa.offline}
    </div>
  )
}
