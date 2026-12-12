import { useEffect, useRef, type ReactNode } from 'react'
import { useT } from '@/shared/i18n'
import { cn } from '@/shared/lib/cn'
import { PageHeader } from './PageHeader'

interface PageProps {
  title: string
  /** decorative element after the title, inside the h1 */
  titleAddon?: ReactNode
  subtitle?: ReactNode
  eyebrow?: ReactNode
  /** visually hide the header (the h1 is still announced by screen readers) */
  hideTitle?: boolean
  actions?: ReactNode
  className?: string
  children?: ReactNode
}

/**
 * Every screen renders inside <Page>. It sets document.title and moves focus to the
 * h1 on mount, so screen-reader users hear the new screen after a route change.
 * Mobile-first (390px reference), centred column on larger screens.
 */
export function Page({
  title,
  titleAddon,
  subtitle,
  eyebrow,
  hideTitle = false,
  actions,
  className,
  children,
}: PageProps) {
  const t = useT()
  const headingRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    document.title = `${title} · ${t.app.name}`
    headingRef.current?.focus({ preventScroll: true })
  }, [title, t.app.name])

  return (
    <div
      className={cn(
        'mx-auto flex w-full max-w-lg flex-col gap-5 px-5 pt-[calc(1.25rem+env(safe-area-inset-top))] pb-6',
        className,
      )}
    >
      <PageHeader
        title={title}
        titleAddon={titleAddon}
        subtitle={subtitle}
        eyebrow={eyebrow}
        actions={actions}
        headingRef={headingRef}
        className={cn(hideTitle && 'sr-only')}
      />
      {children}
    </div>
  )
}
