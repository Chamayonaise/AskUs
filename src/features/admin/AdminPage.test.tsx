import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeMember, renderApp, signedIn } from '@/test/render'
import type * as AdminApi from './api'
import {
  addFallbackQuestions,
  addMember,
  AdminFailure,
  closeInvitations,
  deleteMember,
  fetchAdminMembers,
  fetchCalendar,
  fetchFallbackBank,
  fetchOverview,
  openInvitations,
  rerollFallback,
  updateFallback,
  updateQuestionText,
  type AdminOverview,
} from './api'
import { inviteLink, parseLines } from './utils'

vi.mock('./api', async (importOriginal) => {
  const actual = await importOriginal<typeof AdminApi>()
  return {
    ...actual,
    fetchOverview: vi.fn<typeof AdminApi.fetchOverview>(),
    fetchCalendar: vi.fn<typeof AdminApi.fetchCalendar>(),
    updateQuestionText: vi.fn<typeof AdminApi.updateQuestionText>(),
    rerollFallback: vi.fn<typeof AdminApi.rerollFallback>(),
    fetchAdminMembers: vi.fn<typeof AdminApi.fetchAdminMembers>(),
    fetchFallbackBank: vi.fn<typeof AdminApi.fetchFallbackBank>(),
    openInvitations: vi.fn<typeof AdminApi.openInvitations>(),
    closeInvitations: vi.fn<typeof AdminApi.closeInvitations>(),
    addMember: vi.fn<typeof AdminApi.addMember>(),
    renameMember: vi.fn<typeof AdminApi.renameMember>(),
    deleteMember: vi.fn<typeof AdminApi.deleteMember>(),
    addFallbackQuestions: vi.fn<typeof AdminApi.addFallbackQuestions>(),
    updateFallback: vi.fn<typeof AdminApi.updateFallback>(),
    deleteFallback: vi.fn<typeof AdminApi.deleteFallback>(),
  }
})

const admin = fakeMember({ is_admin: true })

const overview = (overrides: Partial<AdminOverview> = {}): AdminOverview => ({
  memberCount: 3,
  linkedCount: 2,
  inviteCode: null,
  inviteMaxMembers: null,
  fallbackRemaining: 42,
  fallbackUsed: 5,
  upcomingCount: 4,
  nextFreeDay: '2026-12-02',
  lastTickAt: '2026-11-29T17:00:00Z',
  lastTickStatus: 'succeeded',
  ...overrides,
})

const calendar: AdminApi.CalendarDay[] = [
  {
    day: '2026-11-29',
    questionId: 'q-today',
    text: 'Qui a mangé le dernier yaourt ?',
    kind: 'single',
    isFallback: false,
    planned: false,
    authorName: 'Emma',
  },
  {
    day: '2026-11-30',
    questionId: 'q-bob',
    text: 'Qui ronfle le plus ?',
    kind: 'pair_free',
    isFallback: false,
    planned: false,
    authorName: 'Bob',
  },
  {
    day: '2026-12-01',
    questionId: 'f-1',
    text: 'Qui serait le pire colocataire ?',
    kind: 'single',
    isFallback: true,
    planned: true,
    authorName: null,
  },
]

beforeEach(() => {
  vi.mocked(fetchCalendar).mockResolvedValue(calendar)
  vi.mocked(fetchOverview).mockResolvedValue(overview())
  vi.mocked(fetchAdminMembers).mockResolvedValue([
    admin,
    fakeMember({ id: 'm-jeremy', user_id: null, email: null, display_name: 'Jeremy' }),
    fakeMember({
      id: 'm-bob',
      user_id: null,
      email: 'bob@gmail.com',
      display_name: 'Bob',
      is_admin: false,
    }),
  ])
  vi.mocked(fetchFallbackBank).mockResolvedValue([
    { id: 'f1', text: 'Qui ronfle le plus fort ?', kind: 'single' },
    { id: 'f2', text: 'Quel duo finirait en garde à vue ?', kind: 'pair_free' },
  ])
})

afterEach(() => vi.clearAllMocks())

const setup = (member = admin) => renderApp('/admin', { auth: signedIn(), member })

describe('accès', () => {
  it('un membre non admin est renvoyé à l’accueil, sans lien vers l’administration', async () => {
    setup(fakeMember())
    expect(await screen.findByRole('link', { name: 'Ask Us' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Administration' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Administration' })).not.toBeInTheDocument()
    expect(fetchOverview).not.toHaveBeenCalled()
  })

  it('l’admin a un lien dans l’en-tête et voit l’état de l’app', async () => {
    setup()
    expect(await screen.findByRole('heading', { name: 'Administration' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Administration' })).toHaveAttribute('href', '/admin')
    const state = screen.getByRole('region', { name: 'État' })
    expect(await within(state).findByText('42')).toBeInTheDocument()
    expect(
      within(state).getByText(/Premier jour sans question : mercredi 2 décembre/),
    ).toBeInTheDocument()
    expect(within(state).getByText('OK')).toBeInTheDocument()
    expect(within(state).getByText(/Dernier passage : 29 novembre à 18:00/)).toBeInTheDocument()
  })

  it('alerte quand la banque de secours est presque vide', async () => {
    vi.mocked(fetchOverview).mockResolvedValue(overview({ fallbackRemaining: 3 }))
    setup()
    expect(await screen.findByText('Presque vide : ajoute des questions')).toBeInTheDocument()
  })
})

describe('calendrier', () => {
  it('montre les questions à venir : membres et ChatGPT prévue', async () => {
    setup()
    const today = await screen.findByRole('article', { name: /^Aujourd’hui, dimanche 29 novembre/ })
    expect(today).toHaveTextContent('Question de Emma')
    expect(today).toHaveTextContent('publiée')
    expect(within(today).queryByRole('button', { name: 'Modifier' })).not.toBeInTheDocument()
    const bob = screen.getByRole('article', { name: 'lundi 30 novembre' })
    expect(bob).toHaveTextContent('Question de Bob')
    expect(bob).toHaveTextContent('Binôme libre')
    expect(bob).toHaveTextContent('Qui ronfle le plus ?')
    expect(screen.getByRole('article', { name: 'mardi 1 décembre' })).toHaveTextContent(
      'ChatGPT · prévue',
    )
  })

  it('corrige la question d’un membre', async () => {
    const user = userEvent.setup()
    vi.mocked(updateQuestionText).mockResolvedValue()
    setup()
    const bob = await screen.findByRole('article', { name: 'lundi 30 novembre' })
    await user.click(within(bob).getByRole('button', { name: 'Modifier' }))
    const input = within(bob).getByRole('textbox')
    await user.clear(input)
    await user.type(input, 'Qui ronfle le plus fort ?')
    await user.click(within(bob).getByRole('button', { name: 'Enregistrer' }))
    expect(updateQuestionText).toHaveBeenCalledWith('q-bob', 'Qui ronfle le plus fort ?')
  })

  it('question de ChatGPT prévue : la modifier ou en tirer une autre', async () => {
    const user = userEvent.setup()
    vi.mocked(rerollFallback).mockResolvedValue()
    vi.mocked(updateFallback).mockResolvedValue()
    setup()
    const planned = await screen.findByRole('article', { name: 'mardi 1 décembre' })
    await user.click(within(planned).getByRole('button', { name: 'Autre question' }))
    expect(rerollFallback).toHaveBeenCalledWith('2026-12-01', expect.anything())
    await user.click(within(planned).getByRole('button', { name: 'Modifier' }))
    await user.type(within(planned).getByRole('textbox'), ' (version longue)')
    await user.click(within(planned).getByRole('button', { name: 'Enregistrer' }))
    expect(updateFallback).toHaveBeenCalledWith(
      'f-1',
      'Qui serait le pire colocataire ? (version longue)',
    )
  })
})

describe('invitations', () => {
  it('ouvre les invitations puis affiche le lien à partager', async () => {
    const user = userEvent.setup()
    vi.mocked(openInvitations).mockImplementation(async () => {
      vi.mocked(fetchOverview).mockResolvedValue(
        overview({ inviteCode: 'ABCDEF123456', inviteMaxMembers: 13 }),
      )
      return 'ABCDEF123456'
    })
    setup()
    const section = await screen.findByRole('region', { name: 'Invitations' })
    await user.click(await within(section).findByRole('button', { name: 'Ouvrir les invitations' }))
    expect(openInvitations).toHaveBeenCalledWith(13, expect.anything())
    expect(await within(section).findByRole('textbox', { name: "Lien d'invitation" })).toHaveValue(
      inviteLink('ABCDEF123456'),
    )
    expect(section).toHaveTextContent('(3/13 membres)')
  })

  it('fermeture confirmée : le nombre de comptes nettoyés est annoncé', async () => {
    const user = userEvent.setup()
    vi.mocked(fetchOverview).mockResolvedValue(overview({ inviteCode: 'ABCDEF123456' }))
    vi.mocked(closeInvitations).mockImplementation(async () => {
      vi.mocked(fetchOverview).mockResolvedValue(overview())
      return 2
    })
    setup()
    const section = await screen.findByRole('region', { name: 'Invitations' })
    await user.click(await within(section).findByRole('button', { name: 'Fermer les invitations' }))
    expect(closeInvitations).not.toHaveBeenCalled()
    await user.click(within(section).getByRole('button', { name: 'Oui, fermer' }))
    expect(await within(section).findByRole('status')).toHaveTextContent(
      'Invitations fermées. 2 comptes sans profil supprimés.',
    )
  })
})

describe('membres', () => {
  it('on ne peut pas se retirer soi-même ; un membre avec historique ne part pas', async () => {
    const user = userEvent.setup()
    vi.mocked(deleteMember).mockRejectedValue(new AdminFailure('has_history'))
    setup()
    const me = await screen.findByRole('article', { name: 'Alice' })
    expect(within(me).queryByRole('button', { name: 'Retirer' })).not.toBeInTheDocument()

    expect(screen.getByRole('article', { name: 'Jeremy' })).toHaveTextContent('en attente')
    const bob = screen.getByRole('article', { name: 'Bob' })
    expect(bob).toHaveTextContent('jamais connecté')
    await user.click(within(bob).getByRole('button', { name: 'Retirer' }))
    await user.click(within(bob).getByRole('button', { name: 'Oui, retirer' }))
    expect(deleteMember).toHaveBeenCalledWith('m-bob', expect.anything())
    expect(await within(bob).findByRole('alert')).toHaveTextContent('a déjà participé')
  })

  it('ajoute un membre par email', async () => {
    const user = userEvent.setup()
    vi.mocked(addMember).mockResolvedValue()
    setup()
    await user.type(
      await screen.findByRole('textbox', { name: 'Adresse Gmail (facultative)' }),
      'chloe@gmail.com',
    )
    await user.type(screen.getByRole('textbox', { name: 'Nom affiché' }), 'Chloé')
    await user.click(screen.getByRole('button', { name: 'Ajouter le membre' }))
    expect(addMember).toHaveBeenCalledWith('chloe@gmail.com', 'Chloé')
  })
})

describe('banque de secours', () => {
  it('ajout en masse : une question par ligne, doublons annoncés', async () => {
    const user = userEvent.setup()
    vi.mocked(addFallbackQuestions).mockResolvedValue(1)
    setup()
    const input = await screen.findByRole('textbox', {
      name: 'Ajouter des questions (une par ligne)',
    })
    await user.type(input, '  Qui chante sous la douche ?  {Enter}{Enter}Qui ronfle le plus fort ?')
    await user.click(screen.getByRole('button', { name: 'Binôme libre' }))
    await user.click(screen.getByRole('button', { name: 'Ajouter 2 questions' }))
    expect(addFallbackQuestions).toHaveBeenCalledWith(
      ['Qui chante sous la douche ?', 'Qui ronfle le plus fort ?'],
      'pair_free',
    )
    expect(await screen.findByRole('status')).toHaveTextContent(
      '1 question ajoutée (1 doublon ignoré).',
    )
    expect(input).toHaveValue('')
  })

  it('une ligne trop courte bloque l’envoi', async () => {
    const user = userEvent.setup()
    setup()
    await user.type(
      await screen.findByRole('textbox', { name: 'Ajouter des questions (une par ligne)' }),
      'Qui ronfle le plus fort ?{Enter}abc',
    )
    expect(screen.getByText(/1 ligne hors 5-280 caractères : « abc »/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ajouter 2 questions' })).toBeDisabled()
  })

  it('filtre la liste', async () => {
    const user = userEvent.setup()
    setup()
    const list = await screen.findByRole('region', { name: 'Banque de secours' })
    expect(await within(list).findAllByRole('article')).toHaveLength(2)
    await user.type(within(list).getByRole('searchbox'), 'duo')
    expect(within(list).getAllByRole('article')).toHaveLength(1)
    expect(within(list).getByText(/garde à vue/)).toBeInTheDocument()
  })
})

describe('utilitaires', () => {
  it('parseLines et inviteLink', () => {
    expect(parseLines('  a  \n\n b\n')).toEqual(['a', 'b'])
    expect(inviteLink('ABC', 'https://askus.example')).toBe(
      'https://askus.example/rejoindre?invitation=ABC',
    )
  })
})
