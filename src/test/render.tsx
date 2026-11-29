import type { Session } from '@supabase/supabase-js'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { routes } from '@/app/router'
import { AuthContext, type AuthState } from '@/features/auth/auth-context'
import { currentMemberKey, type Member } from '@/features/auth/useCurrentMember'

export const TEST_USER_ID = 'b0000000-0000-4000-8000-000000000001'

export function fakeSession(email = 'alice@askus.local'): Session {
  return { user: { id: TEST_USER_ID, email } } as unknown as Session
}

export function fakeMember(overrides: Partial<Member> = {}): Member {
  return {
    id: 'a0000000-0000-4000-8000-000000000001',
    user_id: TEST_USER_ID,
    email: 'alice@askus.local',
    display_name: 'Alice',
    avatar_url: null,
    is_admin: false,
    created_at: '2026-01-01T00:00:00Z',
    ...overrides,
  }
}

type Options = {
  auth: AuthState
  /** Membre lié à la session (null = compte non membre). Ignoré hors session. */
  member?: Member | null
}

/** Rend l'app (vraies routes) à `path`, sans réseau : auth et membre sont injectés. */
export function renderApp(path: string, { auth, member = null }: Options) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  })
  if (auth.status === 'signed-in') {
    queryClient.setQueryData(currentMemberKey(auth.session.user.id), member)
  }
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  const utils = render(
    <QueryClientProvider client={queryClient}>
      <AuthContext value={auth}>
        <RouterProvider router={router} />
      </AuthContext>
    </QueryClientProvider>,
  )
  return { ...utils, router }
}

export const signedOut: AuthState = { status: 'signed-out', session: null }
export const loading: AuthState = { status: 'loading', session: null }
export const signedIn = (email?: string): AuthState => ({
  status: 'signed-in',
  session: fakeSession(email),
})
