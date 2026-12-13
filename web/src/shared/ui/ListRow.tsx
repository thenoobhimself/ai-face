import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { cn } from '@/shared/lib/cn'
import { ChevronRightIcon } from './icons'

interface ListRowProps {
  /** usually an <Avatar> */
  leading?: ReactNode
  title: string
  subtitle?: string | undefined
  /** right side: short text (time) or any node */
  trailing?: ReactNode
  /** show a chevron on the right (navigation rows) */
  chevron?: boolean
  /** navigation */
  to?: string
  /** action (ignored when `to` is set) */
  onClick?: () => void
  className?: string
}

/**
 * Glass list row: avatar + name (17px semibold) + subtitle + time/chevron.
 * Renders a link, a button, or a plain block. Put it inside an <li>.
 */
export function ListRow({
  leading,
  title,
  subtitle,
  trailing,
  chevron = false,
  to,
  onClick,
  className,
}: ListRowProps) {
  const classes = cn(
    'glass flex min-h-18 w-full items-center gap-3.5 rounded-card px-4 py-3 text-left',
    (to !== undefined || onClick) && 'transition hover:bg-white active:scale-[0.99]',
    className,
  )
  const content = (
    <>
      {leading}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-name font-semibold text-ink">{title}</span>
        {subtitle && <span className="truncate text-[0.8125rem] text-ink-2">{subtitle}</span>}
      </span>
      {typeof trailing === 'string' ? (
        <span className="shrink-0 self-start pt-0.5 text-[0.75rem] text-ink-subtle">
          {trailing}
        </span>
      ) : (
        trailing
      )}
      {chevron && <ChevronRightIcon className="size-5 shrink-0 text-ink-faint" />}
    </>
  )
  if (to !== undefined)
    return (
      <Link to={to} className={classes}>
        {content}
      </Link>
    )
  if (onClick)
    return (
      <button type="button" onClick={onClick} className={classes}>
        {content}
      </button>
    )
  return <div className={classes}>{content}</div>
}
