import { Outlet, ScrollRestoration } from 'react-router'
import { OfflineBanner } from './OfflineBanner'

export function RootLayout() {
  return (
    <>
      <OfflineBanner />
      <Outlet />
      <ScrollRestoration />
    </>
  )
}
