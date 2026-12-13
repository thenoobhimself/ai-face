import { Check, Hourglass, Info, TriangleAlert, type LucideIcon } from 'lucide-react'
import { cn } from '@/shared/lib/cn'

export type StatusTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger'

/** Icon + colour per tone: the word (label) and the icon carry the meaning, not the colour. */
const icons: Record<Exclude<StatusTone, 'neutral'>, { Icon: LucideIcon; color: string }> = {
  info: { Icon: Info, color: 'text-info' },
  success: { Icon: Check, color: 'text-success' },
  warning: { Icon: Hourglass, color: 'text-warning' },
  danger: { Icon: TriangleAlert, color: 'text-danger' },
}

interface StatusPillProps {
  label: string
  tone?: StatusTone
  /** animate the icon (connecting / live) */
  pulse?: boolean
  /** stronger fill when shown over video */
  overMedia?: boolean
  /** announce changes to screen readers (role="status") */
  live?: boolean
  className?: string
}

/** Pill with a status icon and a word. Status = word + icon + colour, never colour alone. */
export function StatusPill({
  label,
  tone = 'success',
  pulse = false,
  overMedia = false,
  live = true,
  className,
}: StatusPillProps) {
  const icon = tone === 'neutral' ? null : icons[tone]
  return (
    <span
      role={live ? 'status' : undefined}
      className={cn(
        'inline-flex min-h-8 items-center gap-2 rounded-full px-3 text-[0.8125rem] font-semibold text-ink',
        overMedia ? 'glass-strong' : 'glass',
        className,
      )}
    >
      {icon ? (
        <icon.Icon
          aria-hidden
          strokeWidth={2.5}
          className={cn('size-3.5 shrink-0', icon.color, pulse && 'animate-pulse')}
        />
      ) : (
        <span aria-hidden className="size-2 rounded-full bg-ink-faint" />
      )}
      {label}
    </span>
  )
}
