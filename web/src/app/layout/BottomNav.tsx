import type { ReactNode } from 'react'
import { NavLink } from 'react-router'
import { useT } from '@/shared/i18n'
import { cn } from '@/shared/lib/cn'
import { CircleIcon, HomeIcon, LiveIcon, SettingsIcon } from '@/shared/ui/icons'
import { paths } from '@/shared/config/paths'

interface Item {
  to: string
  label: string
  icon: ReactNode
  end?: boolean
}

/**
 * Floating glass tab bar, 12px from the edges, 24px radius. 4 items, icon + visible label,
 * 64px targets. Active item = soft teal pill behind the icon + teal label.
 */
export function BottomNav() {
  const t = useT()
  const items: Item[] = [
    { to: paths.home, label: t.nav.home, icon: <HomeIcon />, end: true },
    { to: paths.live, label: t.nav.live, icon: <LiveIcon /> },
    { to: paths.circle, label: t.nav.circle, icon: <CircleIcon /> },
    { to: paths.settings, label: t.nav.settings, icon: <SettingsIcon /> },
  ]

  return (
    <nav
      aria-label={t.nav.label}
      className="fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-40 mx-auto max-w-lg rounded-card glass-strong shadow-glass-lg"
    >
      <ul className="grid grid-cols-4 px-1.5 py-1.5">
        {items.map((item) => (
          <li key={item.to}>
            <NavLink
              to={item.to}
              end={item.end ?? false}
              className={({ isActive }) =>
                cn(
                  'group flex min-h-16 flex-col items-center justify-center gap-1 rounded-2xl text-[0.75rem] font-semibold',
                  isActive ? 'text-accent' : 'text-ink-2 hover:text-ink',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    aria-hidden
                    className={cn(
                      'grid h-8 w-14 place-items-center rounded-full transition-colors [&_svg]:size-[22px]',
                      isActive && 'bg-accent-soft',
                    )}
                  >
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  )
}
