import { Outlet } from 'react-router'
import { useT } from '@/shared/i18n'
import { AmbientBackground } from '@/shared/ui'
import { SkipLink } from './SkipLink'

/** Unauthenticated screens: login, register, guest /join flow. */
export function PublicLayout() {
  const t = useT()
  return (
    <div className="flex min-h-dvh flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <AmbientBackground />
      <SkipLink />
      <header className="mx-auto w-full max-w-lg px-5 pt-4">
        <p className="text-[0.8125rem] font-bold text-accent">{t.app.name}</p>
      </header>
      <main id="main" className="flex-1">
        <Outlet />
      </main>
    </div>
  )
}
