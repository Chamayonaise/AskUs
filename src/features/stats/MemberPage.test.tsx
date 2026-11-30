import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { MemberSummary } from '@/features/questions/api'
import { fakeMember, fakeQuestion, renderApp, signedIn } from '@/test/render'
import type { MemberStats } from './api'

const auth = signedIn()
const me = fakeMember()
const ALICE = me.id
const BOB = 'a0000000-0000-4000-8000-000000000002'
const CHLOE = 'a0000000-0000-4000-8000-000000000003'
const DAVID = 'a0000000-0000-4000-8000-000000000004'

const members: MemberSummary[] = [
  { id: ALICE, display_name: 'Alice', avatar_url: null },
  { id: BOB, display_name: 'Bob', avatar_url: null },
  { id: CHLOE, display_name: 'Chloé', avatar_url: null },
  { id: DAVID, display_name: 'David', avatar_url: null },
]

function fakeStats(overrides: Partial<MemberStats> = {}): MemberStats {
  return {
    questions: 12,
    votes_cast: 10,
    self_votes: 2,
    consensus: { agreed: 8, counted: 10 },
    wins: [],
    fans: [],
    favorite_targets: [],
    ...overrides,
  }
}

const wins = (count: number): MemberStats['wins'] =>
  Array.from({ length: count }, (_, index) => ({
    question_id: `q${index}`,
    scheduled_date: `2026-11-${String(28 - index).padStart(2, '0')}`,
    text: `Question ${index} ?`,
    votes: 3,
    total: 5,
  }))

describe('profil d’un membre', () => {
  it('affiche les cinq statistiques d’un autre membre', async () => {
    renderApp(`/membre/${BOB}`, {
      auth,
      member: me,
      members,
      stats: {
        [BOB]: fakeStats({
          wins: wins(2),
          fans: [
            { member_id: CHLOE, votes: 4 },
            { member_id: ALICE, votes: 4 },
            { member_id: DAVID, votes: 1 },
          ],
          favorite_targets: [{ member_id: DAVID, votes: 5 }],
        }),
      },
    })

    expect(await screen.findByRole('heading', { name: 'Bob', level: 1 })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Modifier mon profil/ })).not.toBeInTheDocument()

    const card = (title: string) => screen.getByRole('heading', { name: title }).closest('article')!

    expect(within(card('Victoires')).getByText('2')).toBeInTheDocument()
    expect(card('Narcissisme')).toHaveTextContent('2votes pour soi sur 10')

    const fans = card('Fan n°1')
    expect(fans).toHaveTextContent('Chloé et Alice')
    expect(fans).toHaveTextContent('4 votes pour Bob, à égalité')
    expect(within(fans).getByRole('link', { name: 'Profil de Chloé' })).toHaveAttribute(
      'href',
      `/membre/${CHLOE}`,
    )
    expect(card('Cible préférée')).toHaveTextContent('David5 votes de Bob')

    const consensus = card('Dans le consensus')
    expect(consensus).toHaveTextContent('80 %')
    expect(consensus).toHaveTextContent('Dans le sens du vent')
    expect(consensus).toHaveTextContent('8 votes sur 10 pour le choix arrivé en tête')

    const wonList = screen.getByRole('heading', { name: 'Questions remportées' }).parentElement!
    const links = within(wonList).getAllByRole('link')
    expect(links[0]).toHaveAttribute('href', '/q/2026-11-28')
    expect(links[0]).toHaveTextContent('Question 0 ?')
    expect(links[0]).toHaveTextContent('3/5')

    expect(screen.getByText(/Calculé sur 12 questions où tu as voté/)).toBeInTheDocument()

    const others = screen.getByRole('navigation', { name: 'Autres membres' })
    expect(within(others).queryByRole('link', { name: 'Profil de Bob' })).not.toBeInTheDocument()
    expect(within(others).getAllByRole('link')).toHaveLength(3)
  })

  it('parle à la 2e personne sur mon propre profil, avec un lien vers les réglages', async () => {
    renderApp(`/membre/${ALICE}`, {
      auth,
      member: me,
      members,
      stats: { [ALICE]: fakeStats({ self_votes: 0, consensus: { agreed: 0, counted: 0 } }) },
    })

    expect(await screen.findByRole('link', { name: /Modifier mon profil/ })).toHaveAttribute(
      'href',
      '/reglages',
    )
    expect(screen.getByText('Personne n’a encore voté pour toi')).toBeInTheDocument()
    expect(screen.getByText('Tu n’as encore voté pour personne')).toBeInTheDocument()
    expect(screen.getByText('Pas encore de vote à comparer avec le groupe.')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Questions remportées' })).not.toBeInTheDocument()
  })

  it('n’affiche rien tant que je n’ai voté nulle part', async () => {
    renderApp(`/membre/${BOB}`, {
      auth,
      member: me,
      members,
      stats: { [BOB]: fakeStats({ questions: 0 }) },
    })

    expect(
      await screen.findByText(/Les statistiques se débloquent quand tu votes/),
    ).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Victoires' })).not.toBeInTheDocument()
  })

  it('replie la liste des victoires au-delà de cinq', async () => {
    renderApp(`/membre/${BOB}`, {
      auth,
      member: me,
      members,
      stats: { [BOB]: fakeStats({ wins: wins(7) }) },
    })

    const wonList = (await screen.findByRole('heading', { name: 'Questions remportées' }))
      .parentElement!
    expect(within(wonList).getAllByRole('link')).toHaveLength(5)
    await userEvent.click(screen.getByRole('button', { name: 'Tout voir (7)' }))
    expect(within(wonList).getAllByRole('link')).toHaveLength(7)
  })

  it('identifiant invalide : membre introuvable', async () => {
    renderApp('/membre/pas-un-id', { auth, member: me, members })
    expect(await screen.findByRole('heading', { name: 'Membre introuvable' })).toBeInTheDocument()
  })

  it('membre inconnu : membre introuvable', async () => {
    const unknown = 'a0000000-0000-4000-8000-0000000000ff'
    renderApp(`/membre/${unknown}`, {
      auth,
      member: me,
      members,
      stats: { [unknown]: fakeStats() },
    })
    expect(await screen.findByRole('heading', { name: 'Membre introuvable' })).toBeInTheDocument()
  })
})

describe('accès au profil', () => {
  it('les avatars des résultats et l’auteur de la question mènent au profil', async () => {
    const question = fakeQuestion({
      hasVoted: true,
      voterCount: 1,
      authorId: BOB,
      authorName: 'Bob',
    })
    renderApp('/', {
      auth,
      member: me,
      members,
      today: question,
      votes: {
        [question.id]: [{ voter_id: ALICE, target_a: CHLOE, target_b: null, pair_id: null }],
      },
    })

    expect(await screen.findByRole('link', { name: 'Profil de Chloé' })).toHaveAttribute(
      'href',
      `/membre/${CHLOE}`,
    )
    expect(screen.getByRole('link', { name: 'Bob' })).toHaveAttribute('href', `/membre/${BOB}`)
  })

  it('les réglages mènent à mes statistiques', async () => {
    renderApp('/reglages', { auth, member: me, members })
    expect(await screen.findByRole('link', { name: /Mes statistiques/ })).toHaveAttribute(
      'href',
      `/membre/${ALICE}`,
    )
  })
})
