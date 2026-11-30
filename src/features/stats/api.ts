import { z } from 'zod'
import { supabase } from '@/lib/supabase'

const memberCount = z.object({ member_id: z.string(), votes: z.number().int() })

/** Réponse de la RPC member_stats (jsonb), vérifiée ici car le type généré est `Json`. */
const memberStatsSchema = z.object({
  questions: z.number().int(),
  votes_cast: z.number().int(),
  self_votes: z.number().int(),
  consensus: z.object({ agreed: z.number().int(), counted: z.number().int() }),
  wins: z.array(
    z.object({
      question_id: z.string(),
      scheduled_date: z.iso.date(),
      text: z.string(),
      votes: z.number().int(),
      total: z.number().int(),
    }),
  ),
  fans: z.array(memberCount),
  favorite_targets: z.array(memberCount),
})

export type MemberStats = z.infer<typeof memberStatsSchema>
export type MemberCount = z.infer<typeof memberCount>

export class MemberStatsFailure extends Error {
  readonly reason: 'member_not_found' | 'generic'

  constructor(reason: MemberStatsFailure['reason']) {
    super(reason)
    this.reason = reason
  }
}

/**
 * Stats d'un membre, calculées par la base sur les seules questions où JE suis votant
 * (RLS de `votes`) : jamais plus que ce que je vois déjà dans les résultats.
 */
export async function fetchMemberStats(memberId: string): Promise<MemberStats> {
  const { data, error } = await supabase.rpc('member_stats', { p_member_id: memberId })
  if (error) {
    throw new MemberStatsFailure(
      error.message === 'member_not_found' || error.code === '22P02'
        ? 'member_not_found'
        : 'generic',
    )
  }
  return memberStatsSchema.parse(data)
}
