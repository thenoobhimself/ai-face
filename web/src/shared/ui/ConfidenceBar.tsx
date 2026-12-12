import type { SignatureColor } from '@/services'
import { cn } from '@/shared/lib/cn'
import { signatureStyles } from './signature'

interface ConfidenceBarProps {
  /** 0..1 */
  value: number
  /** accessible name, e.g. "Certitude" */
  label: string
  color?: SignatureColor | undefined
  className?: string
}

/** Thin rounded bar in the person's signature colour (role="meter", value in %). */
export function ConfidenceBar({ value, label, color, className }: ConfidenceBarProps) {
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100)
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      aria-valuetext={`${pct} %`}
      className={cn('h-1.5 w-full overflow-hidden rounded-full bg-ink/8', className)}
    >
      <div
        className={cn(
          'h-full rounded-full transition-[width] duration-500',
          color ? signatureStyles[color].bar : 'bg-ink-faint',
        )}
        style={{ width: `${pct}%` }}
      />
    </div>
  )
}
