import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type * as ApiModule from '@/features/questions/api'
import { fetchHistory } from '@/features/questions/api'
import { fakeMember, fakeQuestion, renderApp, signedIn } from '@/test/render'

vi.mock('@/features/questions/api', async (importOriginal) => {
  const actual = await importOriginal<typeof ApiModule>()
  return { ...actual, fetchHistory: vi.fn<typeof ApiModule.fetchHistory>() }
})

const fetchHistoryMock = vi.mocked(fetchHistory)
afterEach(() => vi.clearAllMocks())

const auth = signedIn()
const member = fakeMember()

describe('historique', () => {
  it('liste les jours passés avec auteur, badge « À voter » et lien vers la question', async () => {
    renderApp('/historique', {
      auth,
      member,
      history: [
        [
          fakeQuestion({ id: 'q1', scheduledDate: '2026-11-28', text: 'Hier ?', hasVoted: false }),
          fakeQuestion({
            id: 'q2',
            scheduledDate: '2026-11-27',
            text: 'Avant-hier ?',
            hasVoted: true,
            voterCount: 5,
            isFallback: true,
            authorName: null,
          }),
        ],
      ],
    })

    const items = await screen.findAllByRole('link', { name: /\?/ })
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveAttribute('href', '/q/2026-11-28')
    expect(items[0]).toHaveTextContent('samedi 28 novembre')
    expect(items[0]).toHaveTextContent('Emma')
    expect(within(items[0]!).getByText('À voter')).toBeInTheDocument()
    expect(items[1]).toHaveTextContent('ChatGPT')
    expect(items[1]).toHaveTextContent('5 votes')
    expect(within(items[1]!).queryByText('À voter')).not.toBeInTheDocument()
  })

  it('affiche l’année pour les jours d’une autre année que le plus récent', async () => {
    renderApp('/historique', {
      auth,
      member,
      history: [
        [
          fakeQuestion({ id: 'q1', scheduledDate: '2027-01-02' }),
          fakeQuestion({ id: 'q2', scheduledDate: '2026-12-31' }),
        ],
      ],
    })
    const items = await screen.findAllByRole('link', { name: /train/ })
    expect(items[0]).not.toHaveTextContent('2027')
    expect(items[1]).toHaveTextContent('31 décembre 2026')
  })

  it('état vide', async () => {
    renderApp('/historique', { auth, member, history: [[]] })
    expect(await screen.findByText(/Pas encore d'historique/)).toBeInTheDocument()
  })

  it('charge les jours précédents à partir de la dernière date reçue', async () => {
    const page = Array.from({ length: 20 }, (_, index) =>
      fakeQuestion({
        id: `q${index}`,
        scheduledDate: `2026-11-${String(28 - index).padStart(2, '0')}`,
      }),
    )
    fetchHistoryMock.mockResolvedValue([
      fakeQuestion({ id: 'old', scheduledDate: '2026-11-08', text: 'Très ancienne ?' }),
    ])
    renderApp('/historique', { auth, member, history: [page] })

    await userEvent.click(await screen.findByRole('button', { name: 'Voir les jours précédents' }))

    expect(fetchHistoryMock).toHaveBeenCalledWith('2026-11-09')
    expect(await screen.findByText('Très ancienne ?')).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Voir les jours précédents' }),
    ).not.toBeInTheDocument()
  })
})

describe('question passée (/q/:date)', () => {
  it('affiche la question avec un retour vers l’historique', async () => {
    renderApp('/q/2026-11-28', {
      auth,
      member,
      today: fakeQuestion({ id: 'today', scheduledDate: '2026-11-29' }),
      byDate: {
        '2026-11-28': fakeQuestion({ id: 'q1', scheduledDate: '2026-11-28', text: 'Hier ?' }),
      },
      members: [],
    })
    expect(await screen.findByRole('heading', { name: 'Hier ?' })).toBeInTheDocument()
    expect(screen.getByText(/Question passée/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: "Retour à l'historique" })).toHaveAttribute(
      'href',
      '/historique',
    )
  })

  it('jour sans question', async () => {
    renderApp('/q/2026-10-01', { auth, member, byDate: { '2026-10-01': null } })
    expect(
      await screen.findByRole('heading', { name: 'Pas de question ce jour-là' }),
    ).toBeInTheDocument()
  })

  it('date invalide', async () => {
    renderApp('/q/n-importe-quoi', { auth, member })
    expect(
      await screen.findByRole('heading', { name: 'Pas de question ce jour-là' }),
    ).toBeInTheDocument()
  })

  it('la date du jour renvoie vers la question du jour', async () => {
    const { router } = renderApp('/q/2026-11-29', {
      auth,
      member,
      today: fakeQuestion({ scheduledDate: '2026-11-29' }),
      byDate: { '2026-11-29': fakeQuestion({ scheduledDate: '2026-11-29' }) },
    })
    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/'))
  })
})

describe('navigation', () => {
  it('barre du bas avec l’onglet actif', async () => {
    renderApp('/historique', { auth, member, history: [[]] })
    const nav = await screen.findByRole('navigation', { name: 'Navigation principale' })
    await screen.findByText(/Pas encore d'historique/)
    expect(within(nav).getByRole('link', { name: 'Historique' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(within(nav).getByRole('link', { name: "Aujourd'hui" })).not.toHaveAttribute(
      'aria-current',
    )
  })
})
