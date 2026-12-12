import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { HOME_HEADING, renderApp } from '@/test/renderApp'

describe('routing', () => {
  it('redirects a protected screen to login, then back after sign-in', async () => {
    const user = userEvent.setup()
    const { router } = renderApp('/circle')

    expect(await screen.findByRole('heading', { level: 1, name: 'Connexion' })).toBeInTheDocument()
    expect(router.state.location.search).toBe('?next=%2Fcircle')

    await user.click(screen.getByRole('button', { name: 'Se connecter (compte démo)' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Mon cercle' })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Navigation principale' })).toBeInTheDocument()
  })

  it('navigates between screens with the bottom nav and signs out', async () => {
    const user = userEvent.setup()
    const { services } = renderApp('/login')
    await user.click(await screen.findByRole('button', { name: 'Se connecter (compte démo)' }))
    expect(await screen.findByRole('heading', { level: 1, name: HOME_HEADING })).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: 'En direct' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'En direct' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'En direct' })).toHaveAttribute('aria-current', 'page')

    await user.click(screen.getByRole('link', { name: 'Paramètres' }))
    await user.click(await screen.findByRole('button', { name: 'Se déconnecter' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Connexion' })).toBeInTheDocument()
    expect(await services.auth.getSession()).toBeNull()
  })

  it('serves the guest join flow without a session', async () => {
    renderApp('/join/some-token')
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Invitation FACEConnect' }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
  })

  it('shows a 404 page for unknown routes', async () => {
    renderApp('/nope')
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Page introuvable' }),
    ).toBeInTheDocument()
  })
})
