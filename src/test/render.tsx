import type { Session } from '@supabase/supabase-js'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { routes } from '@/app/router'
import { AuthContext, type AuthState } from '@/features/auth/auth-context'
import { currentMemberKey, type Member } from '@/features/auth/useCurrentMember'
import type { Group } from '@/features/groups/api'
import { groupKeys } from '@/features/groups/hooks'
import { memberPhotosKey } from '@/features/members/photos'
import type { MemberSummary, Question } from '@/features/questions/api'
import { questionKeys } from '@/features/questions/hooks'
import type { MemberStats } from '@/features/stats/api'
import { statsKeys } from '@/features/stats/hooks'
import type { Pair, Vote } from '@/lib/results'

export const TEST_USER_ID = 'b0000000-0000-4000-8000-000000000001'
export const TEST_GROUP_ID = 'c0000000-0000-4000-8000-000000000001'

export function fakeSession(email = 'alice@askus.local'): Session {
  return { user: { id: TEST_USER_ID, email } } as unknown as Session
}

export function fakeMember(overrides: Partial<Member> = {}): Member {
  return {
    id: 'a0000000-0000-4000-8000-000000000001',
    group_id: TEST_GROUP_ID,
    user_id: TEST_USER_ID,
    email: 'alice@askus.local',
    display_name: 'Alice',
    avatar_url: null,
    is_admin: false,
    is_observer: false,
    created_at: '2026-01-01T00:00:00Z',
    ...overrides,
  }
}

type Options = {
  auth: AuthState
  /** Membre lié à la session (null = compte non membre). Ignoré hors session. */
  member?: Member | null
  /** Question du jour en cache (null = pas de question aujourd'hui). */
  today?: Question | null
  members?: MemberSummary[]
  pairs?: Record<string, Pair[]>
  votes?: Record<string, Vote[]>
  /** Pages de l'historique déjà chargées (une page par tableau). */
  history?: Question[][]
  /** Questions par date (/q/:date), null = pas de question ce jour-là. */
  byDate?: Record<string, Question | null>
  /** Statistiques par membre (/membre/:id). */
  stats?: Record<string, MemberStats>
  /** Mes groupes (par défaut : un seul, donc pas de sélecteur). */
  groups?: Group[]
}

/** Rend l'app (vraies routes) à `path`, sans réseau : auth et membre sont injectés. */
export function renderApp(
  path: string,
  {
    auth,
    member = null,
    today = null,
    members,
    pairs = {},
    votes = {},
    history,
    byDate = {},
    stats = {},
    groups = [{ id: TEST_GROUP_ID, name: 'Coloc', isActive: true }],
  }: Options,
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  })
  if (auth.status === 'signed-in') {
    queryClient.setQueryData(currentMemberKey(auth.session.user.id), member)
  }
  // Pas de photos par défaut (évite une requête réseau dans chaque test).
  queryClient.setQueryData(memberPhotosKey, new Map())
  queryClient.setQueryData(groupKeys.mine, groups)
  queryClient.setQueryData(questionKeys.today, today)
  if (members) queryClient.setQueryData(questionKeys.members, members)
  for (const [id, list] of Object.entries(pairs))
    queryClient.setQueryData(questionKeys.pairs(id), list)
  for (const [id, list] of Object.entries(votes))
    queryClient.setQueryData(questionKeys.votes(id), list)
  for (const [date, question] of Object.entries(byDate)) {
    queryClient.setQueryData(questionKeys.byDate(date), question)
  }
  for (const [memberId, value] of Object.entries(stats)) {
    queryClient.setQueryData(statsKeys.member(memberId), value)
  }
  if (history) {
    queryClient.setQueryData(questionKeys.history, {
      pages: history,
      pageParams: history.map((_, index) =>
        index === 0 ? null : (history[index - 1]?.at(-1)?.scheduledDate ?? null),
      ),
    })
  }
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  const utils = render(
    <QueryClientProvider client={queryClient}>
      <AuthContext value={auth}>
        <RouterProvider router={router} />
      </AuthContext>
    </QueryClientProvider>,
  )
  return { ...utils, router, queryClient }
}

export const signedOut: AuthState = { status: 'signed-out', session: null }
export const loading: AuthState = { status: 'loading', session: null }
export const signedIn = (email?: string): AuthState => ({
  status: 'signed-in',
  session: fakeSession(email),
})

export function fakeQuestion(overrides: Partial<Question> = {}): Question {
  return {
    id: 'q0000000-0000-4000-8000-000000000001',
    text: 'Qui est le plus susceptible de rater son train ?',
    kind: 'single',
    scheduledDate: '2026-11-29',
    isFallback: false,
    authorId: 'a0000000-0000-4000-8000-000000000005',
    authorName: 'Emma',
    authorAvatarUrl: null,
    hasVoted: false,
    voterCount: 0,
    ...overrides,
  }
}
