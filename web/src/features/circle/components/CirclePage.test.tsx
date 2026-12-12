import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { DEMO_MEMBER_IDS } from '@/services/demo'
import { renderApp, signInDemo } from '@/test/renderApp'

async function openCircle(before?: (app: ReturnType<typeof renderApp>) => Promise<void>) {
  const user = userEvent.setup()
  const app = renderApp('/login')
  await signInDemo(user)
  await before?.(app)
  await user.click(screen.getByRole('link', { name: 'Cercle' }))
  await screen.findByRole('heading', { level: 1, name: 'Mon cercle' })
  return { user, ...app }
}

async function openMember(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(await screen.findByRole('link', { name: new RegExp(`^${name},`) }))
  return screen.findByRole('heading', { level: 1, name })
}

describe('My circle: compact grouped list', () => {
  it('groups members by category, with count, first note and enrolled icons', async () => {
    await openCircle()
    const sections = await screen.findAllByRole('region')
    expect(sections.map((s) => within(s).getByRole('heading').textContent)).toEqual([
      'Famille',
      'Amis',
      'Travail',
    ])
    expect(screen.getByText('3 proches')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Inviter un proche' })).toHaveAttribute(
      'href',
      '/invite',
    )

    const family = within(sections[0]!)
    expect(
      family.getByRole('link', { name: 'Sami, famille, reconnu par visage et voix' }),
    ).toHaveAttribute('href', `/circle/${DEMO_MEMBER_IDS[0]}`)
    expect(family.getByText('Ton frère, vit à Lyon')).toBeInTheDocument()
    expect(
      within(sections[2]!).getByRole('link', { name: 'Karim, collègue, reconnu par visage' }),
    ).toBeInTheDocument()
    // no action buttons on rows anymore
    expect(screen.queryByRole('button', { name: /Renommer|Retirer/ })).not.toBeInTheDocument()
  })

  it('capitalizes names for display without changing the stored name', async () => {
    const { services } = await openCircle(async ({ services, queryClient }) => {
      await services.circle.renameMember(DEMO_MEMBER_IDS[0], 'sami dupont')
      await queryClient.invalidateQueries()
    })
    expect(await screen.findByText('Sami Dupont')).toBeInTheDocument()
    const sami = (await services.circle.listMembers()).find((m) => m.id === DEMO_MEMBER_IDS[0])
    expect(sami?.displayName).toBe('sami dupont')
  })
})

describe('Member detail', () => {
  it('shows recognition, edits memo notes on blur, then name and relationship', async () => {
    const { user, services } = await openCircle()
    await openMember(user, 'Sami')
    expect(screen.getByText('Famille · Catégorie : Famille')).toBeInTheDocument()
    expect(screen.getByText('(5 photos)')).toBeInTheDocument()

    const note3 = screen.getByRole('textbox', { name: 'Note 3' })
    expect(screen.getByRole('textbox', { name: 'Note 1' })).toHaveValue('Ton frère, vit à Lyon')
    await user.type(note3, 'Allergique aux noix')
    await user.tab()
    expect(await screen.findByText('Notes enregistrées')).toBeInTheDocument()
    const notes = async () =>
      (await services.circle.listMembers()).find((m) => m.id === DEMO_MEMBER_IDS[0])?.notes
    expect(await notes()).toEqual([
      'Ton frère, vit à Lyon',
      'Sa fille s’appelle Inès',
      'Allergique aux noix',
    ])

    await user.click(screen.getByRole('button', { name: 'Modifier le nom et le lien de Sami' }))
    const dialog = screen.getByRole('dialog', { name: 'Modifier' })
    const input = within(dialog).getByLabelText('Nom affiché')
    await user.clear(input)
    await user.type(input, 'samuel')
    await user.click(within(dialog).getByRole('radio', { name: 'Ami·e' }))
    await user.click(within(dialog).getByRole('button', { name: 'Enregistrer' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Samuel' })).toBeInTheDocument()
    expect(screen.getByText('Ami·e · Catégorie : Amis')).toBeInTheDocument()
  })

  it('removes a member only after confirmation, Cancel focused by default', async () => {
    const { user, services } = await openCircle()
    await openMember(user, 'Lina')

    await user.click(screen.getByRole('button', { name: 'Retirer du cercle' }))
    let dialog = screen.getByRole('dialog', { name: 'Retirer Lina ?' })
    expect(dialog).toHaveTextContent('Lina ne sera plus reconnu(e). Cette action est définitive.')
    expect(within(dialog).getByRole('button', { name: 'Annuler' })).toHaveFocus()
    await user.click(within(dialog).getByRole('button', { name: 'Annuler' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Lina' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Retirer du cercle' }))
    dialog = screen.getByRole('dialog', { name: 'Retirer Lina ?' })
    await user.click(within(dialog).getByRole('button', { name: 'Retirer' }))

    expect(await screen.findByText('Lina a été retiré·e du cercle.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Mon cercle' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /^Lina,/ })).not.toBeInTheDocument()
    expect((await services.circle.listMembers()).map((m) => m.displayName)).toEqual([
      'Karim',
      'Sami',
    ])
  })
})
