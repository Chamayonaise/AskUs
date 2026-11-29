import type { Enums, Tables } from './database.types'

export type QuestionKind = Enums<'question_kind'>
export type Vote = Pick<Tables<'votes'>, 'voter_id' | 'target_a' | 'target_b' | 'pair_id'>
export type Pair = Pick<Tables<'question_pairs'>, 'id' | 'member_a' | 'member_b'>

export type ResultEntry = {
  /** Identifiant stable : id du membre, « a|b » pour un binôme libre, id du binôme prédéfini. */
  key: string
  /** Une personne (single) ou deux (binômes), dans l'ordre canonique. */
  memberIds: string[]
  count: number
  /** Part des votes, entre 0 et 1. */
  share: number
  /** Classement « olympique » : deux ex aequo à la 1re place, le suivant est 3e. */
  rank: number
  tied: boolean
  voterIds: string[]
}

export type Results = {
  total: number
  entries: ResultEntry[]
}

function entryFor(kind: QuestionKind, vote: Vote, pairsById: Map<string, Pair>) {
  if (kind === 'pair_fixed') {
    const pair = vote.pair_id ? pairsById.get(vote.pair_id) : undefined
    if (!pair) return null
    return { key: pair.id, memberIds: [pair.member_a, pair.member_b] }
  }
  if (!vote.target_a) return null
  if (kind === 'pair_free') {
    if (!vote.target_b) return null
    // La base stocke déjà target_a < target_b ; on re-trie par sécurité.
    const memberIds = [vote.target_a, vote.target_b].sort()
    return { key: memberIds.join('|'), memberIds }
  }
  return { key: vote.target_a, memberIds: [vote.target_a] }
}

/**
 * Agrège les votes d'une question. Fonction pure : < 20 votes, aucun besoin de SQL.
 * Tri : plus de votes d'abord, puis `tieBreak` (ex. ordre alphabétique des noms).
 */
export function computeResults(
  kind: QuestionKind,
  votes: readonly Vote[],
  pairs: readonly Pair[] = [],
  tieBreak: (a: string[], b: string[]) => number = () => 0,
): Results {
  const pairsById = new Map(pairs.map((pair) => [pair.id, pair]))
  const byKey = new Map<string, { key: string; memberIds: string[]; voterIds: string[] }>()

  for (const vote of votes) {
    const entry = entryFor(kind, vote, pairsById)
    if (!entry) continue
    const existing = byKey.get(entry.key)
    if (existing) existing.voterIds.push(vote.voter_id)
    else byKey.set(entry.key, { ...entry, voterIds: [vote.voter_id] })
  }

  const total = [...byKey.values()].reduce((sum, entry) => sum + entry.voterIds.length, 0)
  const sorted = [...byKey.values()].sort(
    (a, b) => b.voterIds.length - a.voterIds.length || tieBreak(a.memberIds, b.memberIds),
  )

  const counts = sorted.map((entry) => entry.voterIds.length)
  const entries = sorted.map((entry) => {
    const count = entry.voterIds.length
    return {
      ...entry,
      count,
      share: total === 0 ? 0 : count / total,
      rank: counts.indexOf(count) + 1,
      tied: counts.filter((c) => c === count).length > 1,
    }
  })

  return { total, entries }
}
