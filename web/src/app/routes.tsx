import type { QueryClient } from '@tanstack/react-query'
import { redirect, type LoaderFunctionArgs, type RouteObject } from 'react-router'
import { sessionQueryOptions } from '@/features/auth/api/session'
import type { Services } from '@/services'
import { paths } from '@/shared/config/paths'
import { ErrorPage } from './ErrorPage'
import { FullScreenSpinner } from './FullScreenSpinner'
import { AppLayout } from './layout/AppLayout'
import { PublicLayout } from './layout/PublicLayout'
import { RootLayout } from './layout/RootLayout'
import { NotFound } from './NotFound'

export { paths }

export interface RouterContext {
  services: Services
  queryClient: QueryClient
}

/**
 * Route tree. Every screen is code-split (lazy). Guards are loaders, so a protected
 * screen never renders, even for a frame, without a session.
 */
export function createRoutes({ services, queryClient }: RouterContext): RouteObject[] {
  const getSession = () => queryClient.ensureQueryData(sessionQueryOptions(services))

  const requireAuth = async ({ request }: LoaderFunctionArgs) => {
    if (await getSession()) return null
    const url = new URL(request.url)
    const next = url.pathname + url.search
    return redirect(next === '/' ? paths.login : `${paths.login}?next=${encodeURIComponent(next)}`)
  }

  const guestOnly = async () => ((await getSession()) ? redirect(paths.home) : null)

  return [
    {
      id: 'root',
      element: <RootLayout />,
      errorElement: <ErrorPage />,
      HydrateFallback: FullScreenSpinner,
      children: [
        {
          element: <PublicLayout />,
          loader: guestOnly,
          children: [
            {
              path: paths.login,
              lazy: async () => ({
                Component: (await import('@/features/auth/components/LoginPage')).LoginPage,
              }),
            },
            {
              path: paths.register,
              lazy: async () => ({
                Component: (await import('@/features/auth/components/RegisterPage')).RegisterPage,
              }),
            },
          ],
        },
        {
          // Public guest flow: works with or without a session.
          path: '/join/:token',
          element: <PublicLayout />,
          children: [
            {
              index: true,
              lazy: async () => ({
                Component: (await import('@/features/join/components/JoinPage')).JoinPage,
              }),
            },
          ],
        },
        {
          // Public: guest withdraws consent (code in the #fragment).
          path: '/revoke',
          element: <PublicLayout />,
          children: [
            {
              index: true,
              lazy: async () => ({
                Component: (await import('@/features/join/components/RevokePage')).RevokePage,
              }),
            },
          ],
        },
        {
          element: <AppLayout />,
          loader: requireAuth,
          children: [
            {
              index: true,
              lazy: async () => ({
                Component: (await import('@/features/live/components/HomePage')).HomePage,
              }),
            },
            {
              path: paths.live,
              lazy: async () => ({
                Component: (await import('@/features/live/components/LivePage')).LivePage,
              }),
            },
            {
              path: paths.circle,
              lazy: async () => ({
                Component: (await import('@/features/circle/components/CirclePage')).CirclePage,
              }),
            },
            {
              path: paths.circleMemberPattern,
              lazy: async () => ({
                Component: (await import('@/features/circle/components/MemberDetailPage'))
                  .MemberDetailPage,
              }),
            },
            {
              path: paths.invite,
              lazy: async () => ({
                Component: (await import('@/features/invite/components/InvitePage')).InvitePage,
              }),
            },
            {
              path: paths.settings,
              lazy: async () => ({
                Component: (await import('@/features/settings/components/SettingsPage'))
                  .SettingsPage,
              }),
            },
          ],
        },
        { path: '*', element: <NotFound /> },
      ],
    },
  ]
}
