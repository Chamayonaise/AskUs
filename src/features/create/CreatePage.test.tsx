import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MemberSummary } from '@/features/questions/api'
import { fakeMember, renderApp, signedIn } from '@/test/render'
import type * as CreateApi from './api'
import {
  createQuestion,
  CreateFailure,
  deleteQuestion,
  fetchCurrentDay,
  fetchMyUpcoming,
  fetchTakenDates,
  reorderMyQuestions,
  type UpcomingQuestion,
  updateQuestionText,
} from './api'

vi.mock('./api', async (importOriginal) => {
  const actual = await importOriginal<typeof CreateApi>()
  return {
    ...actual,
    fetchCurrentDay: vi.fn<typeof CreateApi.fetchCurrentDay>(),
    fetchTakenDates: vi.fn<typeof CreateApi.fetchTakenDates>(),
    fetchMyUpcoming: vi.fn<typeof CreateApi.fetchMyUpcoming>(),
    createQuestion: vi.fn<typeof CreateApi.createQuestion>(),
    updateQuestionText: vi.fn<typeof CreateApi.updateQuestionText>(),
    deleteQuestion: vi.fn<typeof CreateApi.deleteQuestion>(),
    reorderMyQuestions: vi.fn<typeof CreateApi.reorderMyQuestions>(),
  }
})

const members: MemberSummary[] = [
  { id: 'm-alice', display_name: 'Alice', avatar_url: null },
  { id: 'm-bob', display_name: 'Bob', avatar_url: null },
  { id: 'm-chloe', display_name: 'Chloé', avatar_url: null },
  { id: 'm-david', display_name: 'David', avatar_url: null },
]

beforeEach(() => {
  vi.mocked(fetchCurrentDay).mockResolvedValue('2026-11-29')
  // Le 3 décembre est pris par quelqu'un d'autre, le 10 par moi.
  vi.mocked(fetchTakenDates).mockResolvedValue(['2026-12-03', '2026-12-10'])
  vi.mocked(fetchMyUpcoming).mockResolvedValue([
    {
      id: 'mine-1',
      text: 'Qui finira le gâteau ?',
      kind: 'single',
      scheduled_date: '2026-12-10',
      question_pairs: [],
    },
  ])
  vi.mocked(createQuestion).mockResolvedValue()
  vi.mocked(updateQuestionText).mockResolvedValue()
  vi.mocked(deleteQuestion).mockResolvedValue()
  vi.mocked(reorderMyQuestions).mockResolvedValue()
})

afterEach(() => vi.clearAllMocks())

const setup = () => renderApp('/creer', { auth: signedIn(), member: fakeMember(), members })
const day = (label: string) => screen.findByRole('button', { name: new RegExp(`^${label}`) })

describe('calendrier', () => {
  it('à partir de demain uniquement, dates prises barrées, mes dates signalées', async () => {
    setup()
    expect(await day('dimanche 29 novembre')).toBeDisabled()
    expect(await day('lundi 30 novembre')).toBeEnabled()
  })

  it('navigation entre les mois et statut des jours', async () => {
    const user = userEvent.setup()
    setup()
    expect(await screen.findByText('novembre 2026')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mois précédent' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Mois suivant' }))
    expect(await screen.findByText('décembre 2026')).toBeInTheDocument()
    expect(
      await screen.findByRole('button', { name: 'jeudi 3 décembre, date déjà prise' }),
    ).toBeDisabled()
    expect(
      screen.getByRole('button', { name: 'jeudi 10 décembre, ta question est déjà programmée' }),
    ).toBeDisabled()
    expect(screen.getByRole('button', { name: 'vendredi 4 décembre' })).toBeEnabled()
    // Une seule requête pour tout l'horizon : de demain à J+365.
    expect(fetchTakenDates).toHaveBeenCalledTimes(1)
    expect(fetchTakenDates).toHaveBeenCalledWith('2026-11-30', '2027-11-29')
  })
})

describe('prochain jour libre', () => {
  it('saute les jours pris et, au clic, sélectionne le jour et affiche son mois', async () => {
    const user = userEvent.setup()
    vi.mocked(fetchTakenDates).mockResolvedValue(['2026-11-30', '2026-12-01'])
    setup()
    const next = await screen.findByRole('button', { name: /^Prochain jour libre/ })
    expect(next).toHaveTextContent('mercredi 2 décembre')
    await user.click(next)
    expect(screen.getByText('décembre 2026')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'mercredi 2 décembre' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(next).toHaveAttribute('aria-pressed', 'true')
  })

  it('se met à jour quand la date choisie vient d’être prise', async () => {
    const user = userEvent.setup()
    vi.mocked(createQuestion).mockRejectedValue(new CreateFailure('date_taken'))
    setup()
    await user.type(
      await screen.findByRole('textbox', { name: 'Question' }),
      'Qui ronfle le plus ?',
    )
    const next = await screen.findByRole('button', { name: /^Prochain jour libre/ })
    expect(next).toHaveTextContent('lundi 30 novembre')
    await user.click(next)
    // Entre-temps, quelqu'un a pris le 30 novembre.
    vi.mocked(fetchTakenDates).mockResolvedValue(['2026-11-30', '2026-12-03', '2026-12-10'])
    await user.click(screen.getByRole('button', { name: 'Programmer la question' }))
    expect(await screen.findByText(/vient d’être prise/)).toBeInTheDocument()
    expect(
      await screen.findByRole('button', { name: /^Prochain jour libre.*1 décembre/ }),
    ).toBeInTheDocument()
  })
})

describe('création', () => {
  it('programme une question simple', async () => {
    const user = userEvent.setup()
    setup()
    await user.type(
      await screen.findByRole('textbox', { name: 'Question' }),
      '  Qui ronfle le plus ?  ',
    )
    await user.click(await day('lundi 30 novembre'))
    await user.click(screen.getByRole('button', { name: 'Programmer la question' }))

    expect(createQuestion).toHaveBeenCalledWith(
      { text: 'Qui ronfle le plus ?', kind: 'single', date: '2026-11-30', pairs: [] },
      expect.anything(),
    )
    expect(await screen.findByRole('status')).toHaveTextContent('lundi 30 novembre')
    expect(screen.getByRole('textbox', { name: 'Question' })).toHaveValue('')
  })

  it('refuse un formulaire incomplet sans appeler le serveur', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(await screen.findByRole('button', { name: 'Programmer la question' }))
    expect(await screen.findByText('Au moins 5 caractères.')).toBeInTheDocument()
    expect(screen.getByText('Choisis une date.')).toBeInTheDocument()
    expect(createQuestion).not.toHaveBeenCalled()
  })

  it('binômes imposés : deux binômes par défaut, envoyés au serveur', async () => {
    const user = userEvent.setup()
    setup()
    await user.type(
      await screen.findByRole('textbox', { name: 'Question' }),
      'Quel duo gagnerait ?',
    )
    await user.click(screen.getByRole('button', { name: 'Binômes imposés' }))

    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Binôme 1, première personne' }),
      'Alice',
    )
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Binôme 1, deuxième personne' }),
      'Bob',
    )
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Binôme 2, première personne' }),
      'Chloé',
    )
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Binôme 2, deuxième personne' }),
      'David',
    )
    await user.click(await day('lundi 30 novembre'))
    await user.click(screen.getByRole('button', { name: 'Programmer la question' }))

    expect(createQuestion).toHaveBeenCalledWith(
      {
        text: 'Quel duo gagnerait ?',
        kind: 'pair_fixed',
        date: '2026-11-30',
        pairs: [
          { memberA: 'm-alice', memberB: 'm-bob' },
          { memberA: 'm-chloe', memberB: 'm-david' },
        ],
      },
      expect.anything(),
    )
  })

  it('date prise entre-temps : message sous le calendrier', async () => {
    const user = userEvent.setup()
    vi.mocked(createQuestion).mockRejectedValue(new CreateFailure('date_taken'))
    setup()
    await user.type(
      await screen.findByRole('textbox', { name: 'Question' }),
      'Qui ronfle le plus ?',
    )
    await user.click(await day('lundi 30 novembre'))
    await user.click(screen.getByRole('button', { name: 'Programmer la question' }))
    expect(await screen.findByText(/vient d’être prise/)).toBeInTheDocument()
  })
})

describe('mes questions programmées', () => {
  it('modifier le texte puis supprimer', async () => {
    const user = userEvent.setup()
    setup()
    const item = await screen.findByRole('article', { name: 'Question du jeudi 10 décembre' })
    expect(item).toHaveTextContent('Qui finira le gâteau ?')

    await user.click(within(item).getByRole('button', { name: 'Modifier le texte' }))
    const textarea = within(item).getByRole('textbox', { name: 'Texte de la question' })
    await user.clear(textarea)
    await user.type(textarea, 'Qui finira la pizza ?')
    await user.click(within(item).getByRole('button', { name: 'Enregistrer' }))
    expect(updateQuestionText).toHaveBeenCalledWith('mine-1', 'Qui finira la pizza ?')

    await user.click(within(item).getByRole('button', { name: 'Supprimer' }))
    await user.click(within(item).getByRole('button', { name: 'Oui, supprimer' }))
    expect(vi.mocked(deleteQuestion).mock.calls[0]?.[0]).toBe('mine-1')
  })

  // Application installée sur iOS : pas de bouton « OK » sur le clavier, Entrée doit suffire.
  it('le champ reçoit le focus et Entrée enregistre au lieu d’aller à la ligne', async () => {
    const user = userEvent.setup()
    setup()
    const item = await screen.findByRole('article', { name: 'Question du jeudi 10 décembre' })

    await user.click(within(item).getByRole('button', { name: 'Modifier le texte' }))
    const textarea = within(item).getByRole('textbox', { name: 'Texte de la question' })
    expect(textarea).toHaveFocus()
    expect(textarea).toHaveAttribute('enterkeyhint', 'done')

    await user.keyboard(' Vraiment ?{Enter}')
    expect(updateQuestionText).toHaveBeenCalledWith('mine-1', 'Qui finira le gâteau ? Vraiment ?')
  })

  it('Échap annule la modification', async () => {
    const user = userEvent.setup()
    setup()
    const item = await screen.findByRole('article', { name: 'Question du jeudi 10 décembre' })

    await user.click(within(item).getByRole('button', { name: 'Modifier le texte' }))
    await user.keyboard(' Brouillon{Escape}')
    expect(within(item).queryByRole('textbox')).not.toBeInTheDocument()
    expect(item).toHaveTextContent('Qui finira le gâteau ?')
    expect(updateQuestionText).not.toHaveBeenCalled()
  })
})

describe('réorganiser mes questions', () => {
  const three: UpcomingQuestion[] = [
    {
      id: 'q-a',
      text: 'Qui ronfle ?',
      kind: 'single',
      scheduled_date: '2026-12-03',
      question_pairs: [],
    },
    {
      id: 'q-b',
      text: 'Qui chante faux ?',
      kind: 'single',
      scheduled_date: '2026-12-10',
      question_pairs: [],
    },
    {
      id: 'q-c',
      text: 'Qui part en premier ?',
      kind: 'single',
      scheduled_date: '2026-12-20',
      question_pairs: [],
    },
  ]
  const rows = () =>
    within(screen.getByRole('list', { name: 'Ordre de mes questions' }))
      .getAllByRole('listitem')
      .map((row) => row.getAttribute('aria-label'))

  it('pas de bouton avec une seule question', async () => {
    setup()
    await screen.findByRole('article', { name: 'Question du jeudi 10 décembre' })
    expect(screen.queryByRole('button', { name: 'Réorganiser' })).not.toBeInTheDocument()
  })

  it('les questions changent de jour, les dates restent ; enregistrement en un appel', async () => {
    const user = userEvent.setup()
    vi.mocked(fetchMyUpcoming).mockResolvedValue(three)
    setup()
    await user.click(await screen.findByRole('button', { name: 'Réorganiser' }))
    expect(screen.getByRole('button', { name: 'Enregistrer l’ordre' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Avancer « Qui ronfle ? »' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Reculer « Qui part en premier ? »' })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Avancer « Qui part en premier ? »' }))
    await user.click(screen.getByRole('button', { name: 'Avancer « Qui part en premier ? »' }))
    expect(rows()).toEqual([
      'jeudi 3 décembre : Qui part en premier ?',
      'jeudi 10 décembre : Qui ronfle ?',
      'dimanche 20 décembre : Qui chante faux ?',
    ])

    // Mise à jour optimiste : la liste suit le nouvel ordre avant la réponse du serveur.
    vi.mocked(fetchMyUpcoming).mockReturnValue(new Promise(() => {}))
    await user.click(screen.getByRole('button', { name: 'Enregistrer l’ordre' }))
    expect(reorderMyQuestions).toHaveBeenCalledWith(['q-c', 'q-a', 'q-b'])
    expect(
      await screen.findByRole('article', { name: 'Question du jeudi 3 décembre' }),
    ).toHaveTextContent('Qui part en premier ?')
    expect(
      screen.getByRole('article', { name: 'Question du dimanche 20 décembre' }),
    ).toHaveTextContent('Qui chante faux ?')
  })

  it('annuler ne change rien', async () => {
    const user = userEvent.setup()
    vi.mocked(fetchMyUpcoming).mockResolvedValue(three)
    setup()
    await user.click(await screen.findByRole('button', { name: 'Réorganiser' }))
    await user.click(screen.getByRole('button', { name: 'Reculer « Qui ronfle ? »' }))
    await user.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(reorderMyQuestions).not.toHaveBeenCalled()
    expect(screen.getByRole('article', { name: 'Question du jeudi 3 décembre' })).toHaveTextContent(
      'Qui ronfle ?',
    )
  })

  it('refus du serveur : ancien ordre rétabli et message', async () => {
    const user = userEvent.setup()
    vi.mocked(fetchMyUpcoming).mockResolvedValue(three)
    vi.mocked(reorderMyQuestions).mockRejectedValue(new CreateFailure('order_stale'))
    setup()
    await user.click(await screen.findByRole('button', { name: 'Réorganiser' }))
    await user.click(screen.getByRole('button', { name: 'Reculer « Qui ronfle ? »' }))
    await user.click(screen.getByRole('button', { name: 'Enregistrer l’ordre' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/vient d’être publiée ou supprimée/)
    expect(screen.getByRole('article', { name: 'Question du jeudi 3 décembre' })).toHaveTextContent(
      'Qui ronfle ?',
    )
  })
})
