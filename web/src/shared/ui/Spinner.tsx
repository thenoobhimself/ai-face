import { cn } from '@/shared/lib/cn'
import { useT } from '@/shared/i18n'

interface SpinnerProps {
  size?: 'sm' | 'md' | 'lg'
  /** true when a visible label already describes the loading state */
  decorative?: boolean
  label?: string
}

const sizes = { sm: 'size-5 border-2', md: 'size-8 border-3', lg: 'size-12 border-4' }

export function Spinner({ size = 'md', decorative = false, label }: SpinnerProps) {
  const t = useT()
  return (
    <span
      role={decorative ? undefined : 'status'}
      aria-hidden={decorative || undefined}
      aria-label={decorative ? undefined : (label ?? t.common.loading)}
      className={cn(
        'inline-block animate-spin rounded-full border-current border-r-transparent',
        sizes[size],
      )}
    />
  )
}
