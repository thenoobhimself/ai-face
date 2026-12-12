import { cn } from '@/shared/lib/cn'

export type StatusTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger'

const dots: Record<StatusTone, string> = {
  neutral: 'bg-ink-faint',
  info: 'bg-info',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
}

interface StatusPillProps {
  label: string
  tone?: StatusTone
  /** animate the dot (connecting / live) */
  pulse?: boolean
  /** stronger fill when shown over video */
  overMedia?: boolean
  /** announce changes to screen readers (role="status") */
  live?: boolean
  className?: string
}

/** Glass pill with a coloured dot. Status = text + colour, never colour alone. */
export function StatusPill({
  label,
  tone = 'success',
  pulse = false,
  overMedia = false,
  live = true,
  className,
}: StatusPillProps) {
  return (
    <span
      role={live ? 'status' : undefined}
      className={cn(
        'inline-flex min-h-8 items-center gap-2 rounded-full px-3 text-[13px] font-semibold text-ink',
        overMedia ? 'glass-strong' : 'glass',
        className,
      )}
    >
      <span
        aria-hidden
        className={cn('size-2 rounded-full', dots[tone], pulse && 'animate-pulse')}
      />
      {label}
    </span>
  )
}
