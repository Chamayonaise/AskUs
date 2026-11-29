import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeMember, fakeQuestion, renderApp, signedIn } from '@/test/render'
import type * as PushModule from './push'
import { disablePush, enablePush, getPushStatus, PushFailure } from './push'

vi.mock('./push', async (importOriginal) => {
  const actual = await importOriginal<typeof PushModule>()
  return {
    ...actual,
    getPushStatus: vi.fn<typeof PushModule.getPushStatus>(),
    enablePush: vi.fn<typeof PushModule.enablePush>(),
    disablePush: vi.fn<typeof PushModule.disablePush>(),
    syncPushSubscription: vi.fn<typeof PushModule.syncPushSubscription>(),
  }
})

const member = fakeMember()

beforeEach(() => {
  try {
    localStorage.clear()
  } catch {
    // jsdom sans stockage : sans importance ici
  }
})
afterEach(() => vi.clearAllMocks())

const today = fakeQuestion()

describe('encart de la page du jour', () => {
  it('propose les notifications, puis disparaît une fois activées', async () => {
    const user = userEvent.setup()
    vi.mocked(getPushStatus).mockResolvedValue('off')
    vi.mocked(enablePush).mockImplementation(async () => {
      vi.mocked(getPushStatus).mockResolvedValue('on')
    })
    renderApp('/', { auth: signedIn(), member, today })
    const prompt = await screen.findByRole('complementary', { name: 'Notifications' })
    await user.click(within(prompt).getByRole('button', { name: 'Activer' }))
    expect(enablePush).toHaveBeenCalled()
    await vi.waitFor(() =>
      expect(
        screen.queryByRole('complementary', { name: 'Notifications' }),
      ).not.toBeInTheDocument(),
    )
  })

  it('« Plus tard » masque l’encart durablement', async () => {
    const user = userEvent.setup()
    vi.mocked(getPushStatus).mockResolvedValue('off')
    const { unmount } = renderApp('/', { auth: signedIn(), member, today })
    await user.click(await screen.findByRole('button', { name: 'Masquer' }))
    expect(screen.queryByRole('complementary', { name: 'Notifications' })).not.toBeInTheDocument()
    unmount()
    renderApp('/', { auth: signedIn(), member, today })
    await screen.findByRole('heading', { name: today.text })
    expect(screen.queryByRole('complementary', { name: 'Notifications' })).not.toBeInTheDocument()
  })

  it('sur iPhone hors app installée : renvoie vers le tutoriel', async () => {
    vi.mocked(getPushStatus).mockResolvedValue('ios-install')
    renderApp('/', { auth: signedIn(), member, today })
    const prompt = await screen.findByRole('complementary', { name: 'Notifications' })
    expect(within(prompt).getByRole('link', { name: 'Comment faire' })).toHaveAttribute(
      'href',
      '/reglages',
    )
  })

  it('rien si non pris en charge ou déjà activé', async () => {
    vi.mocked(getPushStatus).mockResolvedValue('unsupported')
    renderApp('/', { auth: signedIn(), member, today })
    await screen.findByRole('heading', { name: today.text })
    expect(screen.queryByRole('complementary', { name: 'Notifications' })).not.toBeInTheDocument()
  })
})

describe('page Réglages', () => {
  it('active puis désactive les notifications de cet appareil', async () => {
    const user = userEvent.setup()
    vi.mocked(getPushStatus).mockResolvedValue('off')
    vi.mocked(enablePush).mockImplementation(async () => {
      vi.mocked(getPushStatus).mockResolvedValue('on')
    })
    vi.mocked(disablePush).mockImplementation(async () => {
      vi.mocked(getPushStatus).mockResolvedValue('off')
    })
    renderApp('/reglages', { auth: signedIn(), member })
    await user.click(await screen.findByRole('button', { name: 'Activer les notifications' }))
    expect(await screen.findByText(/Activées sur cet appareil/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Désactiver' }))
    expect(disablePush).toHaveBeenCalled()
    expect(
      await screen.findByRole('button', { name: 'Activer les notifications' }),
    ).toBeInTheDocument()
  })

  it('autorisation refusée : message explicite', async () => {
    const user = userEvent.setup()
    vi.mocked(getPushStatus).mockResolvedValue('off')
    vi.mocked(enablePush).mockRejectedValue(new PushFailure('denied'))
    renderApp('/reglages', { auth: signedIn(), member })
    await user.click(await screen.findByRole('button', { name: 'Activer les notifications' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Notifications bloquées')
  })

  it('états sans action possible', async () => {
    vi.mocked(getPushStatus).mockResolvedValue('denied')
    renderApp('/reglages', { auth: signedIn(), member })
    expect(await screen.findByText(/Notifications bloquées pour ce site/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Se déconnecter' })).toBeInTheDocument()
  })
})
