import { cn } from '@/shared/lib/cn'

/**
 * primary = solid teal, glass = frosted with ink text, danger-soft = pale red,
 * danger = solid red (final confirmation only), ghost = text only.
 * `secondary` is kept as an alias of `glass`.
 */
export type ButtonVariant = 'primary' | 'glass' | 'secondary' | 'danger-soft' | 'danger' | 'ghost'
export type ButtonSize = 'md' | 'lg'

const base =
  'inline-flex items-center justify-center gap-2 rounded-btn font-semibold transition ' +
  'active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100 ' +
  'select-none [&_svg]:size-5 [&_svg]:shrink-0'

const glass = 'glass text-ink hover:bg-white/75'

const variants: Record<ButtonVariant, string> = {
  primary: 'bg-accent text-accent-ink shadow-[0_6px_20px_rgb(15_118_110/0.25)] hover:bg-accent/90',
  glass,
  secondary: glass,
  'danger-soft': 'bg-danger-soft text-danger hover:bg-danger-soft/80',
  danger: 'bg-danger-strong text-white hover:bg-danger-strong/90',
  ghost: 'text-ink hover:bg-white/60',
}

// Touch targets: md = 48px, lg = 56px. Never smaller.
const sizes: Record<ButtonSize, string> = {
  md: 'min-h-12 px-5 text-[15px]',
  lg: 'min-h-14 px-6 text-base',
}

export function buttonStyles(opts: {
  variant?: ButtonVariant | undefined
  size?: ButtonSize | undefined
  fullWidth?: boolean | undefined
  className?: string | undefined
}): string {
  const { variant = 'primary', size = 'md', fullWidth = false, className } = opts
  return cn(base, variants[variant], sizes[size], fullWidth && 'w-full', className)
}
