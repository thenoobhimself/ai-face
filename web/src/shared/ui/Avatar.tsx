import type { SignatureColor } from '@/services'
import { cn } from '@/shared/lib/cn'
import { initials, signatureStyles } from './signature'

interface AvatarProps {
  /** omit for "unknown person" (neutral "?") */
  name?: string
  color?: SignatureColor
  size?: 'sm' | 'md' | 'lg' | 'xl'
  className?: string
}

const sizes = {
  sm: 'size-8 text-xs ring-2',
  md: 'size-11 text-[0.9375rem] ring-2',
  lg: 'size-14 text-lg ring-2',
  xl: 'size-20 text-2xl ring-[3px]',
}

/**
 * White circle, ring + initials in the person's signature colour. Decorative: the name
 * is always written next to it.
 */
export function Avatar({ name, color = 'amber', size = 'md', className }: AvatarProps) {
  const s = name ? signatureStyles[color] : undefined
  return (
    <span
      aria-hidden
      className={cn(
        'inline-grid shrink-0 place-items-center rounded-full bg-white font-semibold ring-inset',
        sizes[size],
        s ? `${s.ring} ${s.text}` : 'text-ink-subtle ring-border-strong',
        className,
      )}
    >
      {name ? initials(name) : '?'}
    </span>
  )
}
