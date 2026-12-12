import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { DEMO_CREDENTIALS } from '@/services/demo'
import { renderApp, signInDemo } from '@/test/renderApp'

async function openSettings() {
  const user = userEvent.setup()
  const app = renderApp('/login')
  await signInDemo(user)
  await user.click(screen.getByRole('link', { name: 'Paramètres' }))
  await screen.findByRole('heading', { level: 1, name: 'Paramètres' })
  return { user, ...app }
}

describe('Settings', () => {
  it('shows the account and saves sensitivity + cooldown immediately', async () => {
    const { user, services } = await openSettings()
    expect(screen.getByText(DEMO_CREDENTIALS.email)).toBeInTheDocument()

    expect(await screen.findByRole('radio', { name: /Équilibrée/ })).toBeChecked()
    await user.click(screen.getByRole('radio', { name: /Prudente/ }))
    expect(screen.getByRole('radio', { name: /Prudente/ })).toBeChecked()

    await user.click(screen.getByRole('radio', { name: '2 minutes' }))
    await waitFor(async () =>
      expect(await services.settings.getSettings()).toMatchObject({
        sensitivity: 'low',
        cooldownSeconds: 120,
      }),
    )
  })

  it('deletes the account after confirmation (delete_my_account)', async () => {
    const { user, services } = await openSettings()
    await user.click(screen.getByRole('button', { name: 'Supprimer mon compte' }))
    const dialog = screen.getByRole('dialog', { name: 'Supprimer votre compte ?' })
    expect(dialog).toHaveTextContent('irréversible')
    await user.click(within(dialog).getByRole('button', { name: 'Supprimer définitivement' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Connexion' })).toBeInTheDocument()
    await expect(services.auth.signIn(DEMO_CREDENTIALS)).rejects.toMatchObject({
      code: 'invalid_credentials',
    })
  })

  it('opens and closes the wearer voice recorder', async () => {
    const { user } = await openSettings()
    await user.click(screen.getByRole('button', { name: 'Enregistrer ma voix' }))
    const dialog = screen.getByRole('dialog', { name: 'Ma voix' })
    expect(
      within(dialog).getByRole('button', { name: 'Commencer l’enregistrement' }),
    ).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Fermer' }))
    expect(screen.queryByRole('dialog', { name: 'Ma voix' })).not.toBeInTheDocument()
  })
})
