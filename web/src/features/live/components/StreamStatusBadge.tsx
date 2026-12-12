import { useT } from '@/shared/i18n'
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

const pulsing = new Set<StreamStatus>(['connecting', 'reconnecting', 'live'])

interface StreamStatusBadgeProps {
  status: StreamStatus
  /** stronger glass when shown over the video */
  overMedia?: boolean
}

export function StreamStatusBadge({ status, overMedia = false }: StreamStatusBadgeProps) {
  const t = useT()
  return (
    <StatusPill
      tone={tone[status]}
      label={t.status[status]}
      pulse={pulsing.has(status)}
      overMedia={overMedia}
    />
  )
}
