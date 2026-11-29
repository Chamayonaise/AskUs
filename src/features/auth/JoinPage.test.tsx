import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeMember, renderApp, signedIn, signedOut } from '@/test/render'
import type * as InviteModule from './invite'
import { fetchPlaceholders, JoinWithInviteError, joinWithInvite } from './invite'

vi.mock('./invite', async (importOriginal) => {
  const actual = await importOriginal<typeof InviteModule>()
  return {
    ...actual,
    joinWithInvite: vi.fn<typeof InviteModule.joinWithInvite>(),
    fetchPlaceholders: vi.fn<typeof InviteModule.fetchPlaceholders>(),
  }
})

const joinMock = vi.mocked(joinWithInvite)
const placeholdersMock = vi.mocked(fetchPlaceholders)

beforeEach(() => {
  sessionStorage.clear()
  // Par défaut, aucun profil en attente : on rejoint directement.
  placeholdersMock.mockResolvedValue([])
})

afterEach(() => {
  joinMock.mockReset()
  placeholdersMock.mockReset()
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
    expect(joinMock.mock.calls[0]?.[0]).toEqual({ code: '7F3A9C2E81B4' })
    expect(await screen.findByText('Question du jour')).toBeInTheDocument()
    expect(sessionStorage.getItem('askus.invitation')).toBeNull()
  })

  it('code refusé : message clair et possibilité de corriger le code', async () => {
    placeholdersMock.mockRejectedValue(new JoinWithInviteError('invalid_invite'))

    renderApp('/rejoindre?invitation=FAUX00000000', {
      auth: signedIn('pote@gmail.com'),
      member: null,
    })

    expect(await screen.findByRole('alert')).toHaveTextContent("n'est pas valide")
    expect(screen.getByLabelText("Code d'invitation")).toHaveValue('FAUX00000000')
    expect(screen.getByRole('button', { name: 'Rejoindre le groupe' })).toBeInTheDocument()
  })

  it('invitations fermées : message dédié', async () => {
    placeholdersMock.mockRejectedValue(new JoinWithInviteError('invite_closed'))
    renderApp('/rejoindre?invitation=7F3A9C2E81B4', { auth: signedIn(), member: null })
    expect(await screen.findByRole('alert')).toHaveTextContent('invitations sont fermées')
  })

  it('profils en attente : « Je suis… » rattache le compte au profil choisi', async () => {
    const user = userEvent.setup()
    placeholdersMock.mockResolvedValue([
      { id: 'p-jeremy', display_name: 'Jeremy' },
      { id: 'p-romane', display_name: 'Romane' },
    ])
    joinMock.mockResolvedValue(fakeMember({ id: 'p-romane', display_name: 'Romane' }))
    const { router } = renderApp('/rejoindre?invitation=7F3A9C2E81B4', {
      auth: signedIn('romane@gmail.com'),
      member: null,
    })
    expect(await screen.findByRole('heading', { name: 'Qui es-tu ?' })).toBeInTheDocument()
    expect(placeholdersMock).toHaveBeenCalledWith('7F3A9C2E81B4')
    expect(joinMock).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Je suis Romane' }))
    expect(joinMock.mock.calls[0]?.[0]).toEqual({ code: '7F3A9C2E81B4', memberId: 'p-romane' })
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
  })

  it('« Je ne suis pas dans la liste » crée un nouveau profil', async () => {
    const user = userEvent.setup()
    placeholdersMock.mockResolvedValue([{ id: 'p-jeremy', display_name: 'Jeremy' }])
    joinMock.mockResolvedValue(fakeMember())
    renderApp('/rejoindre?invitation=7F3A9C2E81B4', { auth: signedIn(), member: null })
    await user.click(await screen.findByRole('button', { name: 'Je ne suis pas dans la liste' }))
    expect(joinMock.mock.calls[0]?.[0]).toEqual({ code: '7F3A9C2E81B4' })
  })

  it('profil pris entre-temps : message et liste rafraîchie', async () => {
    const user = userEvent.setup()
    placeholdersMock.mockResolvedValue([
      { id: 'p-jeremy', display_name: 'Jeremy' },
      { id: 'p-romane', display_name: 'Romane' },
    ])
    joinMock.mockImplementation(async () => {
      placeholdersMock.mockResolvedValue([{ id: 'p-romane', display_name: 'Romane' }])
      throw new JoinWithInviteError('placeholder_taken')
    })
    renderApp('/rejoindre?invitation=7F3A9C2E81B4', { auth: signedIn(), member: null })
    await user.click(await screen.findByRole('button', { name: 'Je suis Jeremy' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('vient d')
    expect(screen.queryByRole('button', { name: 'Je suis Jeremy' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Je suis Romane' })).toBeInTheDocument()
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
