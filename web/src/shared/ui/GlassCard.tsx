import type { ComponentProps } from 'react'
import { cn } from '@/shared/lib/cn'

type GlassCardProps = Omit<ComponentProps<'section'>, 'ref'> & {
  as?: 'section' | 'div' | 'article' | 'li'
  /** stronger fill (over video or busy backgrounds) */
  strong?: boolean
  /** inside another glass surface: same look, no second blur */
  nested?: boolean
  padding?: 'none' | 'sm' | 'md'
}

const paddings = { none: '', sm: 'p-4', md: 'p-5' }

/** Frosted glass card: white/60, blur, 1px white border, 24px radius, soft shadow. */
export function GlassCard({
  as: Tag = 'section',
  strong = false,
  nested = false,
  padding = 'md',
  className,
  ...rest
}: GlassCardProps) {
  return (
    <Tag
      className={cn(
        'rounded-card',
        nested ? 'glass-nested' : strong ? 'glass-strong' : 'glass',
        paddings[padding],
        className,
      )}
      {...rest}
    />
  )
}
