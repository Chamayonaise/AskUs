import { useQuery } from '@tanstack/react-query'
import { fetchMemberStats, MemberStatsFailure } from './api'

export const statsKeys = {
  all: ['member-stats'] as const,
  member: (memberId: string) => ['member-stats', memberId] as const,
}

export function useMemberStats(memberId: string) {
  return useQuery({
    queryKey: statsKeys.member(memberId),
    queryFn: () => fetchMemberStats(memberId),
    // Un membre inexistant ne le deviendra pas en réessayant.
    retry: (count, error) =>
      !(error instanceof MemberStatsFailure && error.reason === 'member_not_found') && count < 2,
  })
}
