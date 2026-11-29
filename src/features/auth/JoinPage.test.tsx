import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeMember, renderApp, signedIn, signedOut } from '@/test/render'
import type * as InviteModule from './invite'
import { JoinWithInviteError, joinWithInvite } from './invite'

vi.mock('./invite', async (importOriginal) => {
  const actual = await importOriginal<typeof InviteModule>()
  return { ...actual, joinWithInvite: vi.fn<typeof InviteModule.joinWithInvite>() }
})

const joinMock = vi.mocked(joinWithInvite)

beforeEach(() => {
  sessionStorage.clear()
})

afterEach(() => {
  joinMock.mockReset()
})

describe('page /rejoindre', () => {
  it('visiteur avec un lien : bouton Google, code gardé pour le retour', () => {
    renderApp('/rejoindre?invitation=7F3A9C2E81B4', { auth: signedOut })
    expect(screen.getByRole('button', { name: /Continuer avec Google/ })).toBeEnabled()
    expect(screen.queryByLabelText("Code d'invitation")).not.toBeInTheDocument()
    expect(sessionStorage.getItem('askus.invitation')).toBe('7F3A9C2E81B4')
  })

  it('visiteur sans lien : il faut saisir le code', async () => {
    renderApp('/rejoindre', { auth: signedOut })
    const button = screen.getByRole('button', { name: /Continuer avec Google/ })
    expect(button).toBeDisabled()
    await userEvent.type(screen.getByLabelText("Code d'invitation"), 'abc123def456')
    expect(button).toBeEnabled()
  })

  it('retour de Google : rejoint automatiquement avec le code gardé, puis ouvre l’app', async () => {
    sessionStorage.setItem('askus.invitation', '7F3A9C2E81B4')
    joinMock.mockResolvedValue(fakeMember({ display_name: 'Nouveau Pote' }))

    const { router } = renderApp('/rejoindre?next=%2F', {
      auth: signedIn('pote@gmail.com'),
      member: null,
    })

    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    expect(joinMock).toHaveBeenCalledTimes(1)
    expect(joinMock.mock.calls[0]?.[0]).toBe('7F3A9C2E81B4')
    expect(await screen.findByText('Question du jour')).toBeInTheDocument()
    expect(sessionStorage.getItem('askus.invitation')).toBeNull()
  })

  it('code refusé : message clair et possibilité de corriger le code', async () => {
    joinMock.mockRejectedValue(new JoinWithInviteError('invalid_invite'))

    renderApp('/rejoindre?invitation=FAUX00000000', {
      auth: signedIn('pote@gmail.com'),
      member: null,
    })

    expect(await screen.findByRole('alert')).toHaveTextContent("n'est pas valide")
    expect(screen.getByLabelText("Code d'invitation")).toHaveValue('FAUX00000000')
    expect(screen.getByRole('button', { name: 'Rejoindre le groupe' })).toBeInTheDocument()
  })

  it('invitations fermées : message dédié', async () => {
    joinMock.mockRejectedValue(new JoinWithInviteError('invite_closed'))
    renderApp('/rejoindre?invitation=7F3A9C2E81B4', { auth: signedIn(), member: null })
    expect(await screen.findByRole('alert')).toHaveTextContent('invitations sont fermées')
  })

  it('un membre qui ouvre le lien va directement dans l’app', async () => {
    const { router } = renderApp('/rejoindre?invitation=7F3A9C2E81B4', {
      auth: signedIn(),
      member: fakeMember(),
    })
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    expect(joinMock).not.toHaveBeenCalled()
  })
})

describe('écran « Accès réservé »', () => {
  it('propose de saisir un code d’invitation', () => {
    renderApp('/', { auth: signedIn('intrus@gmail.com'), member: null })
    expect(screen.getByRole('link', { name: "J'ai un code d'invitation" })).toHaveAttribute(
      'href',
      '/rejoindre',
    )
  })
})
