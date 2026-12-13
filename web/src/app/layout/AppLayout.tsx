import { Navigate, Outlet } from 'react-router'
import { useSession } from '@/features/auth/api/session'
import { LiveSessionProvider } from '@/features/live/components/LiveSessionProvider'
import { useApplyTextSize } from '@/features/settings/hooks/useApplyTextSize'
import { paths } from '@/shared/config/paths'
import { AmbientBackground } from '@/shared/ui'
import { BottomNav } from './BottomNav'
import { SkipLink } from './SkipLink'

/** Authenticated shell. The loader already guarantees a session on first render. */
export function AppLayout() {
  const { data: session } = useSession()
  useApplyTextSize()

  // Session ended while on a protected screen (sign-out in another tab, expiry...).
  if (session === null) return <Navigate to={paths.login} replace />

  return (
    <LiveSessionProvider>
      <AmbientBackground />
      <div className="flex min-h-dvh flex-col">
        <SkipLink />
        {/* bottom padding = floating nav (64px + 12px inset + 12px air) + safe area */}
        <main id="main" className="flex-1 pb-[calc(6.5rem+env(safe-area-inset-bottom))]">
          <Outlet />
        </main>
        <BottomNav />
      </div>
    </LiveSessionProvider>
  )
}
