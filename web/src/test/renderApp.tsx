import { render } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { AppProviders } from '@/app/providers'
import { createQueryClient } from '@/app/queryClient'
import { createRoutes } from '@/app/routes'
import { createMockServices } from '@/services/mock'
import { createMemoryBackend, type KeyValueBackend } from '@/shared/lib/storage'

/** Home h1: "Bonjour Camille" / "Bonsoir Camille" depending on the time of day. */
export const HOME_HEADING = /^Bon(jour|soir)\b/

/** Renders the real route tree in memory, on an isolated, instant mock backend. */
export function renderApp(initialPath = '/', options: { backend?: KeyValueBackend } = {}) {
  const services = createMockServices({
    backend: options.backend ?? createMemoryBackend(),
    latencyMs: 0,
  })
  const queryClient = createQueryClient()
  const router = createMemoryRouter(createRoutes({ services, queryClient }), {
    initialEntries: [initialPath],
  })
  const utils = render(
    <AppProviders services={services} queryClient={queryClient}>
      <RouterProvider router={router} />
    </AppProviders>,
  )
  return { ...utils, router, services, queryClient }
}

/** Signs in with the demo button and waits for Home. */
export async function signInDemo(user: { click: (el: Element) => Promise<void> }) {
  const { screen } = await import('@testing-library/react')
  await user.click(await screen.findByRole('button', { name: 'Se connecter (compte démo)' }))
  await screen.findByRole('heading', { level: 1, name: HOME_HEADING })
}
