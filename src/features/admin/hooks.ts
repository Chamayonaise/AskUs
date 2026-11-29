import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { questionKeys } from '@/features/questions/hooks'
import type { QuestionKind } from '@/lib/results'
import {
  addFallbackQuestions,
  addMember,
  AdminFailure,
  closeInvitations,
  deleteFallback,
  deleteMember,
  fetchAdminMembers,
  fetchCalendar,
  fetchFallbackBank,
  fetchOverview,
  openInvitations,
  renameMember,
  rerollFallback,
  updateFallback,
  updateQuestionText,
} from './api'

export const adminKeys = {
  all: ['admin'] as const,
  overview: ['admin', 'overview'] as const,
  members: ['admin', 'members'] as const,
  fallback: ['admin', 'fallback'] as const,
  calendar: ['admin', 'calendar'] as const,
}

export function useOverview() {
  return useQuery({ queryKey: adminKeys.overview, queryFn: fetchOverview })
}

export function useAdminMembers() {
  return useQuery({ queryKey: adminKeys.members, queryFn: fetchAdminMembers })
}

export function useCalendar() {
  return useQuery({ queryKey: adminKeys.calendar, queryFn: () => fetchCalendar() })
}

export function useFallbackBank() {
  return useQuery({ queryKey: adminKeys.fallback, queryFn: fetchFallbackBank })
}

/**
 * Après une écriture d'admin : rafraîchit l'admin et la liste des membres du reste de l'app.
 * Les rafraîchissements ne sont pas attendus : le message de résultat s'affiche tout de suite.
 */
function useAdminMutation<TVariables, TData>(
  mutationFn: (variables: TVariables) => Promise<TData>,
  { refreshSelf = false }: { refreshSelf?: boolean } = {},
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn,
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: adminKeys.all })
      void queryClient.invalidateQueries({ queryKey: questionKeys.members })
      // Mon propre nom a pu changer (en-tête).
      if (refreshSelf) void queryClient.invalidateQueries({ queryKey: ['current-member'] })
    },
  })
}

export const useOpenInvitations = () => useAdminMutation(openInvitations)
export const useCloseInvitations = () => useAdminMutation(closeInvitations)

export const useAddMember = () =>
  useAdminMutation(({ email, displayName }: { email: string; displayName: string }) =>
    addMember(email, displayName),
  )
export const useRenameMember = () =>
  useAdminMutation(
    ({ id, displayName }: { id: string; displayName: string }) => renameMember(id, displayName),
    { refreshSelf: true },
  )
export const useDeleteMember = () => useAdminMutation(deleteMember)

export const useAddFallback = () =>
  useAdminMutation(({ texts, kind }: { texts: string[]; kind: QuestionKind }) =>
    addFallbackQuestions(texts, kind),
  )
export const useUpdateFallback = () =>
  useAdminMutation(({ id, text }: { id: string; text: string }) => updateFallback(id, text))
export const useDeleteFallback = () => useAdminMutation(deleteFallback)

export function adminErrorReason(error: unknown) {
  return error instanceof AdminFailure ? error.reason : error ? 'generic' : null
}

export const useUpdateQuestionText = () =>
  useAdminMutation(({ id, text }: { id: string; text: string }) => updateQuestionText(id, text))
export const useRerollFallback = () => useAdminMutation(rerollFallback)
