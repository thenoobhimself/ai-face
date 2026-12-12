import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { HOME_HEADING, renderApp } from '@/test/renderApp'

describe('Login', () => {
  it('validates fields and focuses the first invalid one', async () => {
    const user = userEvent.setup()
    renderApp('/login')
    await user.click(await screen.findByRole('button', { name: 'Se connecter' }))

    const email = screen.getByLabelText('E-mail')
    expect(email).toHaveFocus()
    expect(email).toHaveAccessibleDescription('Ce champ est obligatoire.')
    expect(screen.getByLabelText('Mot de passe')).toBeInvalid()
  })

  it('shows a clear error on wrong credentials', async () => {
    const user = userEvent.setup()
    renderApp('/login')
    await user.type(await screen.findByLabelText('E-mail'), 'demo@faceconnect.app')
    await user.type(screen.getByLabelText('Mot de passe'), 'wrong-password')
    await user.click(screen.getByRole('button', { name: 'Se connecter' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('E-mail ou mot de passe incorrect.')
  })

  it('signs in with email + password (password can be revealed)', async () => {
    const user = userEvent.setup()
    renderApp('/login')
    await user.type(await screen.findByLabelText('E-mail'), ' Demo@FaceConnect.app ')
    const password = screen.getByLabelText('Mot de passe')
    await user.type(password, 'demo1234')
    expect(password).toHaveAttribute('type', 'password')
    await user.click(screen.getByRole('button', { name: 'Afficher le mot de passe' }))
    expect(password).toHaveAttribute('type', 'text')

    await user.click(screen.getByRole('button', { name: 'Se connecter' }))
    expect(await screen.findByRole('heading', { level: 1, name: HOME_HEADING })).toBeInTheDocument()
  })
})

describe('Register', () => {
  it('creates an account and lands on Home', async () => {
    const user = userEvent.setup()
    renderApp('/register')
    await user.type(await screen.findByLabelText('Ton prénom'), 'Nour')
    await user.type(screen.getByLabelText('E-mail'), 'nour@example.com')
    await user.type(screen.getByLabelText('Mot de passe'), 'short')
    await user.click(screen.getByRole('button', { name: 'Créer mon compte' }))
    expect(screen.getByLabelText('Mot de passe')).toHaveFocus()
    expect(
      screen.getByText('Le mot de passe doit faire au moins 8 caractères.'),
    ).toBeInTheDocument()

    await user.type(screen.getByLabelText('Mot de passe'), '-long-enough')
    await user.click(screen.getByRole('button', { name: 'Créer mon compte' }))
    expect(await screen.findByRole('heading', { level: 1, name: HOME_HEADING })).toBeInTheDocument()

    // New account: empty circle, own name in settings
    await user.click(screen.getByRole('link', { name: 'Cercle' }))
    expect(
      await screen.findByRole('heading', { name: 'Votre cercle est vide' }),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: 'Paramètres' }))
    expect(await screen.findByText('Nour')).toBeInTheDocument()
  })

  it('refuses an email that is already used', async () => {
    const user = userEvent.setup()
    renderApp('/register')
    await user.type(await screen.findByLabelText('Ton prénom'), 'X')
    await user.type(screen.getByLabelText('E-mail'), 'demo@faceconnect.app')
    await user.type(screen.getByLabelText('Mot de passe'), 'password123')
    await user.click(screen.getByRole('button', { name: 'Créer mon compte' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Un compte existe déjà avec cet e-mail.',
    )
  })
})
