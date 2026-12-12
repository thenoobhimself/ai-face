import { useEffect, useState } from 'react'
import { useT } from '@/shared/i18n'
import { cn } from '@/shared/lib/cn'
import { signatureStyles } from '@/shared/ui'
import { EyeIcon, MicIcon } from '@/shared/ui/icons'
import type { Recognition } from '../lib/recognition'

/** Who was recognized recently (face: eye icon, voice: mic icon): helps when a name was missed. */
export function RecentList({ items }: { items: Recognition[] }) {
  const t = useT()
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (items.length === 0) return
    const id = setInterval(() => setNow(Date.now()), 10_000)
    return () => clearInterval(id)
  }, [items.length])

  if (items.length === 0) return null

  return (
    <section aria-labelledby="recent-title" className="flex flex-col gap-2">
      <h2 id="recent-title" className="text-lg font-bold">
        {t.live.recentTitle}
      </h2>
      <ul className="flex flex-col divide-y divide-border rounded-3xl border border-border bg-surface">
        {items.map((r) => (
          <li key={r.id} className="flex min-h-14 items-center justify-between gap-3 px-5">
            <span className="flex items-center gap-3">
              {r.source === 'voice' ? (
                <MicIcon className={cn('size-5', signatureStyles[r.member.color].text)} />
              ) : (
                <EyeIcon className={cn('size-5', signatureStyles[r.member.color].text)} />
              )}
              <span className="font-semibold">{r.member.displayName}</span>
              <span className="sr-only">{t.live.recentBy[r.source]}</span>
            </span>
            <span className="text-sm text-ink-muted">
              {t.live.secondsAgo(Math.max(0, Math.round((now - r.at) / 1000)))}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
