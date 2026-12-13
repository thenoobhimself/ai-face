import { CircleCheck, Info, TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/shared/lib/cn'

interface AlertProps {
  tone?: 'danger' | 'success' | 'info'
  children: ReactNode
  className?: string
}

const tones = {
  danger: { className: 'border-danger/25 bg-danger-soft text-danger', Icon: TriangleAlert },
  success: { className: 'border-success/25 bg-success-soft text-success', Icon: CircleCheck },
  info: { className: 'border-info/25 bg-info-soft text-info', Icon: Info },
}

/**
 * Inline message with an icon (colour is never the only signal).
 * danger = role="alert" (interrupts), others = role="status" (polite).
 */
export function Alert({ tone = 'danger', children, className }: AlertProps) {
  const { className: toneClass, Icon } = tones[tone]
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cn(
        'flex items-start gap-2 rounded-btn border px-4 py-3 text-[0.9375rem] font-semibold',
        toneClass,
        className,
      )}
    >
      <Icon aria-hidden strokeWidth={2.25} className="mt-0.5 size-5 shrink-0" />
      <div>{children}</div>
    </div>
  )
}
