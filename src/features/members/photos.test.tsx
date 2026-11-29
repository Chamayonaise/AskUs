import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MemberAvatar } from '@/components/MemberAvatar'
import { supabase } from '@/lib/supabase'
import { fakeMember, renderApp, signedIn } from '@/test/render'
import { PhotoPicker } from './PhotoPicker'
import type * as PhotosModule from './photos'
import { memberPhotosKey } from './photos'

vi.mock('./photos', async (importOriginal) => {
  const actual = await importOriginal<typeof PhotosModule>()
  // jsdom n'a ni createImageBitmap ni canvas : la conversion est simulée.
  return {
    ...actual,
    toSquareJpegBase64: vi.fn<typeof PhotosModule.toSquareJpegBase64>(async () => '/9j/AAAA'),
  }
})

afterEach(() => vi.restoreAllMocks())

function setup(ui: ReactNode, photos: Map<string, string> = new Map()) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  })
  client.setQueryData(memberPhotosKey, photos)
  return { client, ...render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>) }
}

describe('MemberAvatar', () => {
  it('la photo du membre l’emporte sur l’avatar Google, sinon initiales', () => {
    setup(
      <>
        <MemberAvatar memberId="m1" name="Romane" avatarUrl="https://google.example/r.png" />
        <MemberAvatar memberId="m2" name="Jeremy Dupont" />
      </>,
      new Map([['m1', 'data:image/jpeg;base64,/9j/AAAA']]),
    )
    expect(screen.getByAltText('Romane')).toHaveAttribute('src', 'data:image/jpeg;base64,/9j/AAAA')
    expect(screen.getByLabelText('Jeremy Dupont')).toHaveTextContent('JD')
  })
})

describe('PhotoPicker', () => {
  it('envoie la photo choisie (JPEG carré en base64) puis rafraîchit les photos', async () => {
    const user = userEvent.setup()
    const rpc = vi.spyOn(supabase, 'rpc').mockResolvedValue({ data: null, error: null } as never)
    const { client } = setup(<PhotoPicker memberId="m1" name="Romane" />)
    const invalidate = vi.spyOn(client, 'invalidateQueries')
    await user.upload(
      screen.getByLabelText('Photo de Romane'),
      new File(['x'], 'romane.jpg', { type: 'image/jpeg' }),
    )
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('set_member_photo', {
        p_member_id: 'm1',
        p_photo: '/9j/AAAA',
      }),
    )
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: memberPhotosKey }))
  })

  it('refus du serveur : message', async () => {
    const user = userEvent.setup()
    vi.spyOn(supabase, 'rpc').mockResolvedValue({
      data: null,
      error: { message: 'not_admin' },
    } as never)
    setup(<PhotoPicker memberId="m1" name="Romane" />)
    await user.upload(
      screen.getByLabelText('Photo de Romane'),
      new File(['x'], 'romane.jpg', { type: 'image/jpeg' }),
    )
    expect(await screen.findByRole('alert')).toHaveTextContent('ta propre photo')
  })
})

describe('Réglages : ma photo de profil', () => {
  it('la photo est cliquable et change MA photo', async () => {
    const user = userEvent.setup()
    const rpc = vi.spyOn(supabase, 'rpc').mockResolvedValue({ data: null, error: null } as never)
    const member = fakeMember({ id: 'me', display_name: 'Romane' })
    renderApp('/reglages', { auth: signedIn(), member })
    expect(
      await screen.findByRole('button', { name: 'Changer ma photo de profil' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ajouter une photo de profil' })).toBeInTheDocument()
    await user.upload(
      screen.getByLabelText('Photo de Romane'),
      new File(['x'], 'moi.jpg', { type: 'image/jpeg' }),
    )
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('set_member_photo', {
        p_member_id: 'me',
        p_photo: '/9j/AAAA',
      }),
    )
  })
})
