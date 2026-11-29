import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type * as ApiModule from '@/features/questions/api'
import {
  castVote,
  CastVoteFailure,
  fetchTodayQuestion,
  fetchVotes,
  type MemberSummary,
  type Question,
} from '@/features/questions/api'
import { fakeMember, fakeQuestion, renderApp, signedIn } from '@/test/render'

vi.mock('@/features/questions/api', async (importOriginal) => {
  const actual = await importOriginal<typeof ApiModule>()
  return {
    ...actual,
    castVote: vi.fn<typeof ApiModule.castVote>(),
    fetchVotes: vi.fn<typeof ApiModule.fetchVotes>(),
    fetchTodayQuestion: vi.fn<typeof ApiModule.fetchTodayQuestion>(),
  }
})

// Pas de WebSocket Realtime dans les tests.
vi.mock('@/lib/supabase', () => {
  const channel = { on: () => channel, subscribe: () => channel }
  return { supabase: { channel: () => channel, removeChannel: vi.fn<() => void>() } }
})

const castVoteMock = vi.mocked(castVote)
const fetchVotesMock = vi.mocked(fetchVotes)
const fetchTodayMock = vi.mocked(fetchTodayQuestion)

afterEach(() => {
  vi.clearAllMocks()
})

const ME = 'm-alice'
const members: MemberSummary[] = [
  { id: ME, display_name: 'Alice', avatar_url: null },
  { id: 'm-bob', display_name: 'Bob', avatar_url: null },
  { id: 'm-chloe', display_name: 'Chloé', avatar_url: null },
  { id: 'm-david', display_name: 'David', avatar_url: null },
]
const auth = signedIn()
const member = fakeMember({ id: ME, display_name: 'Alice' })

function setup(question = fakeQuestion(), extra: Parameters<typeof renderApp>[1] = { auth }) {
  // Après un vote, l'app redemande la question au serveur : il répond selon l'issue du vote.
  fetchTodayMock.mockImplementation(async (): Promise<Question> => {
    const voted = castVoteMock.mock.settledResults.some((result) => result.type === 'fulfilled')
    return voted ? { ...question, hasVoted: true, voterCount: question.voterCount + 1 } : question
  })
  return renderApp('/', { ...extra, auth, member, today: question, members })
}

describe('question du jour : vote', () => {
  it('affiche la question, son auteur et tous les membres comme candidats', () => {
    setup()
    expect(screen.getByRole('heading', { name: /rater son train/ })).toBeInTheDocument()
    expect(screen.getByText('Emma')).toBeInTheDocument()
    const grid = screen.getByRole('region', { name: 'Voter' })
    expect(within(grid).getAllByRole('button', { pressed: false })).toHaveLength(4)
    expect(within(grid).getByText('(toi)')).toBeInTheDocument()
  })

  it('attribue les questions de la banque de secours à ChatGPT', () => {
    setup(fakeQuestion({ isFallback: true, authorId: null, authorName: null }))
    expect(screen.getByText('Question de ChatGPT')).toBeInTheDocument()
  })

  it('single : sélection, confirmation, puis révélation des résultats', async () => {
    const user = userEvent.setup()
    const question = fakeQuestion()
    castVoteMock.mockResolvedValue()
    fetchVotesMock.mockResolvedValue([
      { voter_id: ME, target_a: 'm-bob', target_b: null, pair_id: null },
      { voter_id: 'm-chloe', target_a: 'm-bob', target_b: null, pair_id: null },
      { voter_id: 'm-bob', target_a: 'm-chloe', target_b: null, pair_id: null },
    ])
    setup(question)

    const submit = screen.getByRole('button', { name: 'Voter' })
    expect(submit).toBeDisabled()

    await user.click(screen.getByRole('button', { name: /Bob/ }))
    await user.click(screen.getByRole('button', { name: 'Voter pour Bob' }))

    expect(castVoteMock).toHaveBeenCalledWith(question.id, { kind: 'single', memberId: 'm-bob' })

    const results = await screen.findByRole('region', { name: 'Résultats' })
    expect(within(results).getByText('3 votes')).toBeInTheDocument()
    const rows = within(results).getAllByRole('listitem')
    expect(rows[0]).toHaveTextContent('Bob')
    expect(rows[0]).toHaveTextContent('67 %')
    expect(rows[0]).toHaveTextContent('ton vote')
    expect(rows[0]).toHaveTextContent('Alice, Chloé')
    expect(rows[1]).toHaveTextContent('Chloé')
    expect(within(results).getByText(/Pas encore voté/).parentElement).toHaveTextContent('David')
  })

  it('pair_free : deux personnes, pas de troisième', async () => {
    const user = userEvent.setup()
    const question = fakeQuestion({ kind: 'pair_free' })
    castVoteMock.mockResolvedValue()
    fetchVotesMock.mockResolvedValue([])
    setup(question)

    await user.click(screen.getByRole('button', { name: /Bob/ }))
    await user.click(screen.getByRole('button', { name: /Chloé/ }))
    await user.click(screen.getByRole('button', { name: /David/ }))
    expect(screen.getByRole('button', { name: /David/ })).toHaveAttribute('aria-pressed', 'false')

    await user.click(screen.getByRole('button', { name: 'Voter pour Bob + Chloé' }))
    expect(castVoteMock).toHaveBeenCalledWith(question.id, {
      kind: 'pair_free',
      memberIds: ['m-bob', 'm-chloe'],
    })
  })

  it('pair_fixed : choix parmi les binômes de la question', async () => {
    const user = userEvent.setup()
    const question = fakeQuestion({ kind: 'pair_fixed' })
    castVoteMock.mockResolvedValue()
    fetchVotesMock.mockResolvedValue([])
    setup(question, {
      auth,
      pairs: {
        [question.id]: [
          { id: 'p1', member_a: ME, member_b: 'm-bob' },
          { id: 'p2', member_a: 'm-chloe', member_b: 'm-david' },
        ],
      },
    })

    await user.click(screen.getByRole('button', { name: 'Chloé + David' }))
    await user.click(screen.getByRole('button', { name: 'Voter pour Chloé + David' }))
    expect(castVoteMock).toHaveBeenCalledWith(question.id, { kind: 'pair_fixed', pairId: 'p2' })
  })

  it('vote refusé : retour à la grille avec un message clair', async () => {
    const user = userEvent.setup()
    castVoteMock.mockRejectedValue(new CastVoteFailure('question_not_found'))
    setup()

    await user.click(screen.getByRole('button', { name: /Bob/ }))
    await user.click(screen.getByRole('button', { name: 'Voter pour Bob' }))

    expect(await screen.findByRole('alert')).toHaveTextContent("n'est plus disponible")
    expect(screen.getByRole('region', { name: 'Voter' })).toBeInTheDocument()
  })
})

describe('question du jour : déjà voté', () => {
  it('affiche directement les résultats, avec les ex aequo', async () => {
    const question = fakeQuestion({ hasVoted: true, voterCount: 2 })
    setup(question, {
      auth,
      votes: {
        [question.id]: [
          { voter_id: ME, target_a: 'm-david', target_b: null, pair_id: null },
          { voter_id: 'm-bob', target_a: 'm-chloe', target_b: null, pair_id: null },
        ],
      },
    })
    const results = await screen.findByRole('region', { name: 'Résultats' })
    const rows = within(results).getAllByRole('listitem')
    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveTextContent('Chloé') // départage alphabétique
    expect(rows[0]).toHaveTextContent('ex aequo')
    expect(rows[1]).toHaveTextContent('ton vote')
    expect(screen.queryByRole('region', { name: 'Voter' })).not.toBeInTheDocument()
    await waitFor(() => expect(fetchVotesMock).not.toHaveBeenCalled())
  })
})
