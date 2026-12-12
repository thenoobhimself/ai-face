import type { ReactNode, Ref } from 'react'
import { cn } from '@/shared/lib/cn'

interface PageHeaderProps {
  title: string
  subtitle?: ReactNode
  /** small line above the title (e.g. the app name) */
  eyebrow?: ReactNode
  /** right side of the title row (status pill, button) */
  actions?: ReactNode
  headingRef?: Ref<HTMLHeadingElement>
  className?: string
}

/** Screen title (28px bold) + optional subtitle. Page renders it; use alone only in custom layouts. */
export function PageHeader({
  title,
  subtitle,
  eyebrow,
  actions,
  headingRef,
  className,
}: PageHeaderProps) {
  return (
    <header className={cn('flex flex-col gap-1', className)}>
      {eyebrow}
      <div className="flex items-start justify-between gap-3">
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="text-title font-bold tracking-tight text-ink outline-none"
        >
          {title}
        </h1>
        {actions && <div className="shrink-0 pt-1">{actions}</div>}
      </div>
      {subtitle && <p className="text-[14px] text-ink-2">{subtitle}</p>}
    </header>
  )
}
