import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { Tables } from '@/lib/database.types'
import { useAuth } from './auth-context'

export type Member = Tables<'members'>

export const currentMemberKey = (userId: string | undefined) => ['current-member', userId] as const

/** Le membre lié au compte connecté (null si le compte n'est pas, ou plus, dans la liste). */
export function useCurrentMember() {
  const auth = useAuth()
  const userId = auth.session?.user.id

  return useQuery({
    queryKey: currentMemberKey(userId),
    enabled: auth.status === 'signed-in',
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<Member | null> => {
      const { data, error } = await supabase
        .from('members')
        .select('*')
        .eq('user_id', userId!)
        .maybeSingle()
      if (error) throw error
      return data
    },
  })
}
