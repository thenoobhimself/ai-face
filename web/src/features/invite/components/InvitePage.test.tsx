import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { renderApp, signInDemo } from '@/test/renderApp'

describe('Invite', () => {
  it('creates a single-use invitation with a QR code and a join link', async () => {
    const user = userEvent.setup()
    const { services } = renderApp('/login')
    await signInDemo(user)
    await user.click(screen.getByRole('link', { name: 'Cercle' }))
    await user.click(await screen.findByRole('link', { name: 'Inviter un proche' }))
    await user.click(await screen.findByRole('button', { name: 'Créer une invitation' }))

    expect(await screen.findByRole('img', { name: 'QR code de l’invitation' })).toHaveAttribute(
      'src',
      expect.stringMatching(/^data:image\/svg\+xml/),
    )
    const link = screen.getByLabelText<HTMLInputElement>('Lien d’invitation')
    expect(link.value).toMatch(/^http:\/\/localhost(:\d+)?\/join\/[\w-]{40,}$/)
    expect(screen.getByText(/^Expire le /)).toBeInTheDocument()

    // The link really opens a pending invitation
    const token = decodeURIComponent(link.value.split('/join/')[1]!)
    expect((await services.invitations.getInvitation(token)).status).toBe('pending')
  })
})
