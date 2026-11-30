import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as AdminApi from '@/features/admin/api'
import { reloadApp } from '@/lib/navigation'
import { fakeMember, fakeQuestion, renderApp, signedIn, TEST_GROUP_ID } from '@/test/render'
import type * as GroupsApi from './api'
import { createGroup, GroupFailure, renameGroup, switchGroup, type Group } from './api'

vi.mock('./api', async (importOriginal) => {
  const actual = await importOriginal<typeof GroupsApi>()
  return {
    ...actual,
    fetchMyGroups: vi.fn<typeof GroupsApi.fetchMyGroups>(),
    switchGroup: vi.fn<typeof GroupsApi.switchGroup>(),
    createGroup: vi.fn<typeof GroupsApi.createGroup>(),
    renameGroup: vi.fn<typeof GroupsApi.renameGroup>(),
  }
})

vi.mock('@/lib/navigation', () => ({ reloadApp: vi.fn<(path: string) => void>() }))

const OTHER_GROUP_ID = 'c0000000-0000-4000-8000-000000000002'

const twoGroups: Group[] = [
  { id: TEST_GROUP_ID, name: '3e1i', isActive: true },
  { id: OTHER_GROUP_ID, name: 'Les cousins', isActive: false },
]

afterEach(() => vi.clearAllMocks())

describe('sélecteur de groupe', () => {
  it('absent quand on n’a qu’un groupe', async () => {
    renderApp('/', { auth: signedIn(), member: fakeMember(), today: fakeQuestion() })
    expect(await screen.findByText(fakeQuestion().text)).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Groupe' })).not.toBeInTheDocument()
  })

  it('affiche le groupe actif et change de groupe en rechargeant l’app', async () => {
    const user = userEvent.setup()
    vi.mocked(switchGroup).mockResolvedValue()
    renderApp('/', {
      auth: signedIn(),
      member: fakeMember(),
      today: fakeQuestion(),
      groups: twoGroups,
    })

    const select = await screen.findByRole('combobox', { name: 'Groupe' })
    expect(select).toHaveValue(TEST_GROUP_ID)
    expect(
      within(select)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['3e1i', 'Les cousins'])

    await user.selectOptions(select, 'Les cousins')
    expect(switchGroup).toHaveBeenCalledWith(OTHER_GROUP_ID)
    await vi.waitFor(() => expect(reloadApp).toHaveBeenCalledWith('/'))
  })

  it('refus de la base : message, pas de rechargement', async () => {
    const user = userEvent.setup()
    vi.mocked(switchGroup).mockRejectedValue(new GroupFailure('group_not_found'))
    renderApp('/', {
      auth: signedIn(),
      member: fakeMember(),
      today: fakeQuestion(),
      groups: twoGroups,
    })

    await user.selectOptions(await screen.findByRole('combobox', { name: 'Groupe' }), 'Les cousins')
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Ce groupe n’existe pas ou tu n’en fais pas partie.',
    )
    expect(reloadApp).not.toHaveBeenCalled()
  })
})

describe('administration du groupe', () => {
  beforeEach(() => {
    vi.spyOn(AdminApi, 'fetchOverview').mockReturnValue(new Promise(() => {}))
    vi.spyOn(AdminApi, 'fetchCalendar').mockReturnValue(new Promise(() => {}))
    vi.spyOn(AdminApi, 'fetchAdminMembers').mockReturnValue(new Promise(() => {}))
    vi.spyOn(AdminApi, 'fetchFallbackBank').mockReturnValue(new Promise(() => {}))
  })

  const setup = () =>
    renderApp('/admin', {
      auth: signedIn(),
      member: fakeMember({ is_admin: true }),
      groups: twoGroups,
    })

  it('renomme le groupe actif', async () => {
    const user = userEvent.setup()
    vi.mocked(renameGroup).mockResolvedValue()
    setup()

    const section = await screen.findByRole('region', { name: 'Groupe' })
    const input = within(section).getByRole('textbox', { name: 'Nom du groupe' })
    expect(input).toHaveValue('3e1i')
    expect(within(section).getByRole('button', { name: 'Renommer' })).toBeDisabled()

    await user.clear(input)
    await user.type(input, 'La 3e1i')
    await user.click(within(section).getByRole('button', { name: 'Renommer' }))
    expect(renameGroup).toHaveBeenCalledWith('La 3e1i')
    expect(await within(section).findByRole('status')).toHaveTextContent('Groupe renommé.')
  })

  it('crée un groupe puis recharge l’administration (le nouveau groupe devient actif)', async () => {
    const user = userEvent.setup()
    vi.mocked(createGroup).mockResolvedValue('c0000000-0000-4000-8000-000000000003')
    setup()

    const section = await screen.findByRole('region', { name: 'Groupe' })
    await user.click(within(section).getByRole('button', { name: 'Créer un autre groupe' }))
    const create = within(section).getByRole('button', { name: 'Créer le groupe' })
    expect(create).toBeDisabled()

    await user.type(
      within(section).getByRole('textbox', { name: 'Nom du nouveau groupe' }),
      'Les voisins',
    )
    await user.click(create)
    expect(createGroup).toHaveBeenCalledWith('Les voisins', false)
    await vi.waitFor(() => expect(reloadApp).toHaveBeenCalledWith('/admin'))
  })

  it('crée un groupe en observateur (sans en faire partie)', async () => {
    const user = userEvent.setup()
    vi.mocked(createGroup).mockResolvedValue('c0000000-0000-4000-8000-000000000004')
    setup()

    const section = await screen.findByRole('region', { name: 'Groupe' })
    await user.click(within(section).getByRole('button', { name: 'Créer un autre groupe' }))
    await user.type(
      within(section).getByRole('textbox', { name: 'Nom du nouveau groupe' }),
      'Mathilde',
    )
    await user.click(
      within(section).getByRole('checkbox', { name: /Je n'en fais pas partie \(observateur\)/ }),
    )
    await user.click(within(section).getByRole('button', { name: 'Créer le groupe' }))
    expect(createGroup).toHaveBeenCalledWith('Mathilde', true)
  })

  it('nom refusé par la base : message', async () => {
    const user = userEvent.setup()
    vi.mocked(createGroup).mockRejectedValue(new GroupFailure('invalid_group_name'))
    setup()

    const section = await screen.findByRole('region', { name: 'Groupe' })
    await user.click(within(section).getByRole('button', { name: 'Créer un autre groupe' }))
    await user.type(within(section).getByRole('textbox', { name: 'Nom du nouveau groupe' }), 'x')
    await user.click(within(section).getByRole('button', { name: 'Créer le groupe' }))
    expect(await within(section).findByRole('alert')).toHaveTextContent(
      'Le nom du groupe doit faire entre 1 et 40 caractères.',
    )
    expect(reloadApp).not.toHaveBeenCalled()
  })
})

describe('observateur', () => {
  it('ne peut pas créer de question : explication à la place du formulaire', async () => {
    renderApp('/creer', {
      auth: signedIn(),
      member: fakeMember({ is_admin: true, is_observer: true }),
    })
    expect(
      await screen.findByText(/Tu observes ce groupe sans en faire partie/),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Programmer/ })).not.toBeInTheDocument()
  })
})
