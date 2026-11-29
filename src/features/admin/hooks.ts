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
  fetchFallbackBank,
  fetchOverview,
  openInvitations,
  renameMember,
  updateFallback,
} from './api'

export const adminKeys = {
  all: ['admin'] as const,
  overview: ['admin', 'overview'] as const,
  members: ['admin', 'members'] as const,
  fallback: ['admin', 'fallback'] as const,
}

export function useOverview() {
  return useQuery({ queryKey: adminKeys.overview, queryFn: fetchOverview })
}

export function useAdminMembers() {
  return useQuery({ queryKey: adminKeys.members, queryFn: fetchAdminMembers })
}

export function useFallbackBank() {
  return useQuery({ queryKey: adminKeys.fallback, queryFn: fetchFallbackBank })
}

/** Après une écriture d'admin : tout l'admin, plus les listes de membres du reste de l'app. */
function useAdminMutation<TVariables, TData>(
  mutationFn: (variables: TVariables) => Promise<TData>,
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn,
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: adminKeys.all }),
        queryClient.invalidateQueries({ queryKey: questionKeys.members }),
        queryClient.invalidateQueries({ queryKey: ['current-member'] }),
      ]),
  })
}

export const useOpenInvitations = () => useAdminMutation(openInvitations)
export const useCloseInvitations = () => useAdminMutation(closeInvitations)

export const useAddMember = () =>
  useAdminMutation(({ email, displayName }: { email: string; displayName: string }) =>
    addMember(email, displayName),
  )
export const useRenameMember = () =>
  useAdminMutation(({ id, displayName }: { id: string; displayName: string }) =>
    renameMember(id, displayName),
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
