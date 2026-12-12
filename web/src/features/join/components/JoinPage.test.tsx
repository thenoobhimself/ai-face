import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEMO_CREDENTIALS } from '@/services/demo'
import { createMockServices } from '@/services/mock'
import { createMemoryBackend } from '@/shared/lib/storage'
import { renderApp } from '@/test/renderApp'

// jsdom has no camera: the flow uses the native picker fallback.
const photo = (n: number) => new File([`jpeg-${n}`], `p${n}.jpg`, { type: 'image/jpeg' })

/** Creates an invitation as the demo user, then signs out (the guest has no account). */
async function makeInvitation() {
  const backend = createMemoryBackend()
  const s = createMockServices({ backend, latencyMs: 0 })
  await s.auth.signIn(DEMO_CREDENTIALS)
  const inv = await s.invitations.createInvitation()
  await s.auth.signOut()
  return { backend, token: inv.token }
}

describe('Join (guest flow)', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })
  let ctx: Awaited<ReturnType<typeof makeInvitation>>
  beforeEach(async () => {
    ctx = await makeInvitation()
  })

  it('summary -> consent -> identity -> photos -> done, then revoke', async () => {
    const user = userEvent.setup()
    const { services } = renderApp(`/join/${ctx.token}`, { backend: ctx.backend })

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Utilisateur vous invite dans son cercle',
      }),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Découvrir et accepter' }))

    // Consent: nothing pre-ticked, both boxes required
    const accept = await screen.findByRole('button', { name: 'J’accepte' })
    expect(accept).toBeDisabled()
    await user.click(screen.getByRole('checkbox', { name: /J’accepte que mon visage/ }))
    expect(accept).toBeDisabled()
    await user.click(screen.getByRole('checkbox', { name: /18 ans/ }))
    await user.click(accept)

    // Identity
    await user.click(await screen.findByRole('button', { name: 'Continuer' }))
    expect(screen.getByLabelText('Votre prénom')).toHaveFocus()
    await user.type(screen.getByLabelText('Votre prénom'), 'Nour')
    await user.click(screen.getByRole('radio', { name: 'Ami·e' }))
    await user.click(screen.getByRole('button', { name: 'Continuer' }))

    // Photos (fallback picker): 3 minimum
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Photos de votre visage' }),
    ).toBeInTheDocument()
    const input = document.getElementById('photo-file') as HTMLInputElement
    await user.upload(input, [photo(1), photo(2)])
    expect(screen.getByText('Encore 1 photo minimum.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Supprimer la photo 2' }))
    await user.upload(input, [photo(3), photo(4)])
    expect(screen.getByText('3 / 5 photos')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Envoyer mes photos' }))

    // Done: revoke link with the code in the #fragment
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Merci Nour !' }),
    ).toBeInTheDocument()
    const revokeLink = screen.getByLabelText<HTMLInputElement>('Lien de retrait').value
    expect(revokeLink).toMatch(/\/revoke#[\w-]+$/)

    // The owner now sees Nour in the circle
    await services.auth.signIn(DEMO_CREDENTIALS)
    const nour = (await services.circle.listMembers()).find((m) => m.displayName === 'Nour')
    expect(nour).toMatchObject({ relationship: 'friend', photoCount: 3 })
    await services.auth.signOut()

    // The invitation cannot be reused
    await expect(services.invitations.getInvitation(ctx.token)).resolves.toMatchObject({
      status: 'accepted',
    })

    // Revoke page (guest) with the code from the link
    const hash = new URL(revokeLink).hash
    const second = renderApp(`/revoke${hash}`, { backend: ctx.backend })
    await user.click(
      await screen.findAllByRole('button', { name: 'Retirer mon accord' }).then((b) => b.at(-1)!),
    )
    expect(
      await screen.findByText('Votre accord a été retiré et vos données supprimées.'),
    ).toBeInTheDocument()
    await second.services.auth.signIn(DEMO_CREDENTIALS)
    expect((await second.services.circle.listMembers()).some((m) => m.displayName === 'Nour')).toBe(
      false,
    )
  })

  it('declining stores nothing', async () => {
    const user = userEvent.setup()
    const { services } = renderApp(`/join/${ctx.token}`, { backend: ctx.backend })
    await user.click(await screen.findByRole('button', { name: 'Découvrir et accepter' }))
    await user.click(await screen.findByRole('button', { name: 'Refuser' }))
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Invitation refusée' }),
    ).toBeInTheDocument()
    expect((await services.invitations.getInvitation(ctx.token)).status).toBe('pending')
  })

  it('explains an unknown or already used invitation', async () => {
    renderApp('/join/not-a-real-token', { backend: ctx.backend })
    expect(await screen.findByRole('alert')).toHaveTextContent('Cette invitation n’existe pas.')
  })
  it('enrollment: refused photos are flagged, retaken with the same ticket, then voice', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: 'not_enough_good_photos',
            accepted: 2,
            required: 3,
            photos: [
              { index: 0, ok: true, reasons: [] },
              { index: 1, ok: false, reasons: ['blurry'] },
              { index: 2, ok: true, reasons: [] },
            ],
          }),
          { status: 422 },
        ),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ accepted: 3, photos: [] })))
    vi.stubGlobal('fetch', fetchMock)

    const user = userEvent.setup()
    const { services } = renderApp(`/join/${ctx.token}`, { backend: ctx.backend })
    // Supabase-like accept: returns enrollment tickets
    const realAccept = services.invitations.acceptInvitation.bind(services.invitations)
    const acceptSpy = vi.fn(async (input: Parameters<typeof realAccept>[0]) => ({
      ...(await realAccept(input)),
      faceTicket: 'face-ticket',
      voiceTicket: 'voice-ticket',
    }))
    services.invitations.acceptInvitation = acceptSpy

    await user.click(await screen.findByRole('button', { name: 'Découvrir et accepter' }))
    await user.click(await screen.findByRole('checkbox', { name: /J’accepte que mon visage/ }))
    await user.click(screen.getByRole('checkbox', { name: /Facultatif : j’accepte aussi/ }))
    await user.click(screen.getByRole('checkbox', { name: /18 ans/ }))
    await user.click(screen.getByRole('button', { name: 'J’accepte' }))
    await user.click(await screen.findByRole('button', { name: 'Continuer' }))
    await user.type(screen.getByLabelText('Votre prénom'), 'Nour')
    await user.click(screen.getByRole('radio', { name: 'Ami·e' }))
    await user.click(screen.getByRole('button', { name: 'Continuer' }))

    const input = (
      await screen.findByRole('heading', { name: 'Photos de votre visage' })
    ).ownerDocument.getElementById('photo-file') as HTMLInputElement
    await user.upload(input, [photo(1), photo(2), photo(3)])
    await user.click(screen.getByRole('button', { name: 'Envoyer mes photos' }))

    expect(await screen.findByText('Photo 2 refusée : photo floue')).toBeInTheDocument()
    expect(screen.getByText(/2 photos acceptées, il en faut 3/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Supprimer la photo 2' }))
    await user.upload(input, [photo(4)])
    await user.click(screen.getByRole('button', { name: 'Envoyer mes photos' }))

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Votre voix (facultatif)' }),
    ).toBeInTheDocument()
    expect(acceptSpy).toHaveBeenCalledTimes(1)
    expect(acceptSpy.mock.calls[0]?.[0]).toMatchObject({ allowVoice: true })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    for (const [, init] of fetchMock.mock.calls) {
      expect((init?.body as FormData).get('ticket')).toBe('face-ticket')
    }

    await user.click(screen.getByRole('button', { name: 'Passer cette étape' }))
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Merci Nour !' }),
    ).toBeInTheDocument()
  })
})
