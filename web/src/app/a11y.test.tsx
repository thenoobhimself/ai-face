import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it } from 'vitest'
import { DEMO_CREDENTIALS } from '@/services/demo'
import { createMockServices } from '@/services/mock'
import { createMemoryBackend } from '@/shared/lib/storage'
import { expectNoA11yViolations } from '@/test/axe'
import { HOME_HEADING, renderApp, signInDemo } from '@/test/renderApp'

describe('accessibility (axe, WCAG 2.2 AA)', () => {
  it.each([
    ['/login', 'Connexion'],
    ['/register', 'Créer un compte'],
    ['/revoke', 'Retirer mon accord'],
    ['/nope', 'Page introuvable'],
  ])('public screen %s', async (path, heading) => {
    renderApp(path)
    await screen.findByRole('heading', { level: 1, name: heading })
    await expectNoA11yViolations()
  })

  it.each([
    [['Accueil'], HOME_HEADING],
    [['En direct'], 'En direct'],
    [['Cercle'], 'Mon cercle'],
    [['Cercle', 'Inviter un proche'], 'Inviter un proche'],
    [['Cercle', /^Sami,/], 'Sami'],
    [['Paramètres'], 'Paramètres'],
  ])('app screen %s', async (links: (string | RegExp)[], heading) => {
    const user = userEvent.setup()
    renderApp('/login')
    await signInDemo(user)
    for (const link of links) await user.click(await screen.findByRole('link', { name: link }))
    await screen.findByRole('heading', { level: 1, name: heading })
    await expectNoA11yViolations()
  })

  it('guest join flow screens', async () => {
    const user = userEvent.setup()
    const backend = createMemoryBackend()
    const s = createMockServices({ backend, latencyMs: 0 })
    await s.auth.signIn(DEMO_CREDENTIALS)
    const { token } = await s.invitations.createInvitation()
    await s.auth.signOut()

    renderApp(`/join/${token}`, { backend })
    await user.click(await screen.findByRole('button', { name: 'Découvrir et accepter' }))
    await screen.findByRole('heading', { level: 1, name: 'Votre accord' })
    await expectNoA11yViolations()

    await user.click(screen.getByRole('checkbox', { name: /J’accepte que mon visage/ }))
    await user.click(screen.getByRole('checkbox', { name: /18 ans/ }))
    await user.click(screen.getByRole('button', { name: 'J’accepte' }))
    await screen.findByRole('heading', { level: 1, name: 'Qui êtes-vous ?' })
    await expectNoA11yViolations()
  })

  it('confirmation dialog', async () => {
    const user = userEvent.setup()
    renderApp('/login')
    await signInDemo(user)
    await user.click(screen.getByRole('link', { name: 'Cercle' }))
    await user.click(await screen.findByRole('link', { name: /^Sami,/ }))
    await user.click(await screen.findByRole('button', { name: 'Retirer du cercle' }))
    await screen.findByRole('dialog')
    await expectNoA11yViolations()
  })
})
