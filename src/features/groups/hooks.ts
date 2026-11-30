import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { reloadApp } from '@/lib/navigation'
import { createGroup, fetchMyGroups, GroupFailure, renameGroup, switchGroup } from './api'

export const groupKeys = {
  mine: ['groups', 'mine'] as const,
}

export function useMyGroups({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({ queryKey: groupKeys.mine, queryFn: fetchMyGroups, enabled, staleTime: 60_000 })
}

/** Change de groupe, puis recharge l'app : aucune donnée de l'ancien groupe ne reste en mémoire. */
export function useSwitchGroup() {
  return useMutation({
    mutationFn: (groupId: string) => switchGroup(groupId),
    onSuccess: () => reloadApp('/'),
  })
}

/** Le nouveau groupe devient le groupe actif : on recharge sur l'administration pour l'équiper. */
export function useCreateGroup() {
  return useMutation({
    mutationFn: ({ name, observer }: { name: string; observer: boolean }) =>
      createGroup(name, observer),
    onSuccess: () => reloadApp('/admin'),
  })
}

export function useRenameGroup() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (name: string) => renameGroup(name),
    onSettled: () => queryClient.invalidateQueries({ queryKey: groupKeys.mine }),
  })
}

export function groupErrorReason(error: unknown) {
  return error instanceof GroupFailure ? error.reason : error ? 'generic' : null
}
