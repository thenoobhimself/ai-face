import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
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

afterEach(() => {
  document.documentElement.style.fontSize = ''
})

describe('Settings', () => {
  it('shows the sections in order, the privacy text and the wearer voice state', async () => {
    await openSettings()
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
    expect(headings).toEqual([
      'Annonces vocales',
      'Reconnaissance',
      'Ma voix',
      'Affichage',
      'Application',
      'Confidentialité',
      'Compte',
      'Zone sensible',
    ])
    expect(screen.getByText(/aucune photo, vidéo ni audio n’est conservé/)).toBeInTheDocument()
    expect(screen.getByText('Répéter un nom au maximum toutes les :')).toBeInTheDocument()
    expect(await screen.findByText('Pas encore enregistrée')).toBeInTheDocument()
  })

  it('radio cards: empty ring when unselected, teal card when selected', async () => {
    const { user } = await openSettings()
    const group = await screen.findByRole('group', { name: 'Ce qui est annoncé' })
    const normal = within(group).getByRole('radio', { name: /^Normal/ })
    const discreet = within(group).getByRole('radio', { name: /^Discret/ })
    expect(normal).toBeChecked()
    expect(discreet).not.toBeChecked()
    expect(normal.closest('label')).toHaveClass('border-accent', 'bg-accent-soft')
    expect(discreet.closest('label')).not.toHaveClass('bg-accent-soft')

    await user.click(discreet)
    expect(discreet).toBeChecked()
    expect(discreet.closest('label')).toHaveClass('border-accent', 'bg-accent-soft')
    expect(normal.closest('label')).not.toHaveClass('bg-accent-soft')
  })

  it('saves the announcement profile', async () => {
    const { user, services } = await openSettings()
    await user.click(await screen.findByRole('radio', { name: /^Assisté/ }))
    await waitFor(async () =>
      expect(await services.settings.getSettings()).toMatchObject({ announceProfile: 'assisted' }),
    )
  })

  it('applies the text size app-wide and saves it', async () => {
    const { user, services } = await openSettings()
    await user.click(await screen.findByRole('radio', { name: 'Très grand' }))
    await waitFor(() => expect(document.documentElement.style.fontSize).toBe('130%'))
    await waitFor(async () =>
      expect(await services.settings.getSettings()).toMatchObject({ textSize: 'xlarge' }),
    )
    await user.click(screen.getByRole('radio', { name: 'Grand' }))
    await waitFor(() => expect(document.documentElement.style.fontSize).toBe('115%'))
  })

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
    let dialog = screen.getByRole('dialog', { name: 'Supprimer ton compte ?' })
    expect(dialog).toHaveTextContent(
      'Ton cercle et toutes les empreintes seront effacés. Cette action est définitive.',
    )
    // Cancel is the default focus and keeps the account
    expect(within(dialog).getByRole('button', { name: 'Annuler' })).toHaveFocus()
    await user.click(within(dialog).getByRole('button', { name: 'Annuler' }))
    expect(screen.queryByRole('dialog', { name: 'Supprimer ton compte ?' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Supprimer mon compte' }))
    dialog = screen.getByRole('dialog', { name: 'Supprimer ton compte ?' })
    await user.click(within(dialog).getByRole('button', { name: 'Supprimer' }))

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
