import type { ReactNode } from 'react'
import { cn } from '@/shared/lib/cn'

interface AlertProps {
  tone?: 'danger' | 'success' | 'info'
  children: ReactNode
  className?: string
}

const tones = {
  danger: 'border-danger/25 bg-danger-soft text-danger',
  success: 'border-success/25 bg-[#e7f6ec] text-success',
  info: 'border-info/25 bg-[#e6eefc] text-info',
}

/** Inline message. danger = role="alert" (interrupts), others = role="status" (polite). */
export function Alert({ tone = 'danger', children, className }: AlertProps) {
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cn(
        'rounded-btn border px-4 py-3 text-[15px] font-semibold',
        tones[tone],
        className,
      )}
    >
      {children}
    </div>
  )
}
