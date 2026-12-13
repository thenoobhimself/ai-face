import type { ReactNode } from 'react'
import type { SignatureColor } from '@/services'
import { cn } from '@/shared/lib/cn'
import { signatureStyles } from './signature'

interface ChipProps {
  children: ReactNode
  /** coloured dot before the label (signature colour) */
  dot?: SignatureColor
  /** solid teal (selected) */
  active?: boolean
  /** stronger fill when shown over video */
  overMedia?: boolean
  onClick?: () => void
  /** for toggle chips (filters) */
  pressed?: boolean
  className?: string
}

/**
 * Glass pill. Interactive when `onClick` is set: 36px visual, 48px touch target (the
 * ::after extends the hit area vertically).
 */
export function Chip({
  children,
  dot,
  active = false,
  overMedia = false,
  onClick,
  pressed,
  className,
}: ChipProps) {
  const classes = cn(
    'relative inline-flex h-9 shrink-0 items-center gap-2 rounded-full px-4 text-[0.8125rem] font-semibold whitespace-nowrap',
    active ? 'bg-accent text-accent-ink shadow-[0_4px_14px_rgb(15_118_110/0.25)]' : 'text-ink',
    !active && (overMedia ? 'glass-strong' : 'glass'),
    className,
  )
  const content = (
    <>
      {dot && <span aria-hidden className={cn('size-2 rounded-full', signatureStyles[dot].dot)} />}
      {children}
    </>
  )
  if (!onClick) return <span className={classes}>{content}</span>
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={pressed}
      className={cn(classes, 'after:absolute after:inset-x-0 after:-inset-y-1.5')}
    >
      {content}
    </button>
  )
}
