import { useT } from '@/shared/i18n'
import { cn } from '@/shared/lib/cn'
import { StatusPill, type StatusTone } from '@/shared/ui'
import type { StreamStatus } from '../types'

const tone: Record<StreamStatus, StatusTone> = {
  idle: 'neutral',
  connecting: 'warning',
  waiting: 'warning',
  live: 'success',
  reconnecting: 'warning',
  error: 'danger',
}

/** Home card: 8px dot colour per state (the word carries the meaning, not the colour). */
const dotColor: Record<StreamStatus, string> = {
  idle: 'bg-ink-faint',
  connecting: 'bg-warning',
  waiting: 'bg-warning',
  reconnecting: 'bg-warning',
  live: 'bg-success',
  error: 'bg-danger',
}

const pulsing = new Set<StreamStatus>(['connecting', 'reconnecting', 'live'])

interface StreamStatusBadgeProps {
  status: StreamStatus
  /** stronger glass when shown over the video */
  overMedia?: boolean
  /** Home card style: cream pill with a small status dot */
  variant?: 'icon' | 'dot'
}

export function StreamStatusBadge({
  status,
  overMedia = false,
  variant = 'icon',
}: StreamStatusBadgeProps) {
  const t = useT()
  if (variant === 'dot') {
    return (
      <span
        role="status"
        className="inline-flex min-h-8 items-center gap-2 rounded-full border border-border bg-bg px-3 text-[0.8125rem] font-semibold text-ink"
      >
        <span
          aria-hidden
          data-testid="stream-dot"
          className={cn('size-2 shrink-0 rounded-full', dotColor[status])}
        />
        {t.status[status]}
      </span>
    )
  }
  return (
    <StatusPill
      tone={tone[status]}
      label={t.status[status]}
      pulse={pulsing.has(status)}
      overMedia={overMedia}
    />
  )
}
