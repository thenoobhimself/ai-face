import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { renderApp, signInDemo } from '@/test/renderApp'

async function openCircle() {
  const user = userEvent.setup()
  const app = renderApp('/login')
  await signInDemo(user)
  await user.click(screen.getByRole('link', { name: 'Cercle' }))
  await screen.findByRole('heading', { level: 1, name: 'Mon cercle' })
  return { user, ...app }
}

describe('My circle', () => {
  it('lists members alphabetically with their relationship', async () => {
    await openCircle()
    const names = (await screen.findAllByRole('article')).map(
      (a) => within(a).getByRole('heading').textContent,
    )
    expect(names).toEqual(['Karim', 'Lina', 'Sami'])
    expect(screen.getByText('3 personnes')).toBeInTheDocument()
    expect(screen.getByText('Famille')).toBeInTheDocument()
  })

  it('renames a member', async () => {
    const { user, services } = await openCircle()
    await user.click(await screen.findByRole('button', { name: 'Renommer Sami' }))
    const dialog = screen.getByRole('dialog', { name: 'Renommer' })
    const input = within(dialog).getByLabelText('Nom affiché')
    await user.clear(input)
    await user.type(input, 'Sami (frère)')
    await user.click(within(dialog).getByRole('button', { name: 'Enregistrer' }))

    expect(await screen.findByRole('heading', { name: 'Sami (frère)' })).toBeInTheDocument()
    const members = await services.circle.listMembers()
    expect(members.map((m) => m.displayName)).toContain('Sami (frère)')
  })

  it('revokes a member only after confirmation', async () => {
    const { user, services } = await openCircle()

    await user.click(await screen.findByRole('button', { name: 'Retirer Lina du cercle' }))
    let dialog = screen.getByRole('dialog', { name: 'Retirer Lina ?' })
    await user.click(within(dialog).getByRole('button', { name: 'Annuler' }))
    expect(screen.getByRole('heading', { name: 'Lina' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Retirer Lina du cercle' }))
    dialog = screen.getByRole('dialog', { name: 'Retirer Lina ?' })
    expect(dialog).toHaveTextContent('supprimées définitivement')
    await user.click(within(dialog).getByRole('button', { name: 'Retirer du cercle' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Lina a été retiré·e du cercle.')
    expect(screen.queryByRole('heading', { name: 'Lina' })).not.toBeInTheDocument()
    expect((await services.circle.listMembers()).map((m) => m.displayName)).toEqual([
      'Karim',
      'Sami',
    ])
  })
})
