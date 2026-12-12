import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { renderApp } from '@/test/renderApp'

describe('Live session', () => {
  it('Start on Home opens the live screen and keeps the session across tabs', async () => {
    const user = userEvent.setup()
    const { services } = renderApp('/login')
    await services.auth.getSession()
    await user.click(await screen.findByRole('button', { name: 'Se connecter (compte démo)' }))
    await user.click(await screen.findByRole('button', { name: 'Démarrer' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'En direct' })).toBeInTheDocument()
    // jsdom has no WebRTC: the player reports it instead of looping.
    expect(await screen.findByRole('alert')).toHaveTextContent('WebRTC')

    await user.click(screen.getByRole('link', { name: 'Accueil' }))
    expect(await screen.findByRole('button', { name: 'Arrêter' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Arrêter' }))
    expect(await screen.findByRole('button', { name: 'Démarrer' })).toBeInTheDocument()
  })

  it('has no speaker toggle on /camera: announcements are switched in Settings', async () => {
    const user = userEvent.setup()
    const { services } = renderApp('/login')
    await user.click(await screen.findByRole('button', { name: 'Se connecter (compte démo)' }))
    await user.click(await screen.findByRole('link', { name: 'En direct' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'En direct' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Annonces vocales' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: 'Paramètres' }))
    // jsdom has no speechSynthesis: the switch explains why it is disabled.
    expect(await screen.findByText(/synthèse vocale n'est pas disponible/)).toBeInTheDocument()
    await services.settings.updateSettings({ audioEnabled: false })
    expect((await services.settings.getSettings()).audioEnabled).toBe(false)
  })
})
