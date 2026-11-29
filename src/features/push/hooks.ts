import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { disablePush, enablePush, getPushStatus, PushFailure } from './push'

export const pushKeys = { status: ['push-status'] as const }

export function usePushStatus() {
  return useQuery({
    queryKey: pushKeys.status,
    queryFn: getPushStatus,
    // L'autorisation peut changer dans les réglages du navigateur : on revérifie au retour.
    staleTime: 0,
    refetchOnWindowFocus: true,
  })
}

function usePushMutation(mutationFn: () => Promise<void>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn,
    onSettled: () => void queryClient.invalidateQueries({ queryKey: pushKeys.status }),
  })
}

export const useEnablePush = () => usePushMutation(enablePush)
export const useDisablePush = () => usePushMutation(disablePush)

export function pushErrorReason(error: unknown) {
  return error instanceof PushFailure ? error.reason : error ? 'generic' : null
}
