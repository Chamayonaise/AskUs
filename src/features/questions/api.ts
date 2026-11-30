import type { CompositeTypes, Tables } from '@/lib/database.types'
import type { Pair, QuestionKind, Vote } from '@/lib/results'
import { supabase } from '@/lib/supabase'

/** Question publiée, telle que renvoyée par get_today_question / get_history. */
export type Question = {
  id: string
  text: string
  kind: QuestionKind
  scheduledDate: string
  isFallback: boolean
  authorId: string | null
  authorName: string | null
  authorAvatarUrl: string | null
  hasVoted: boolean
  voterCount: number
}

export type MemberSummary = Pick<Tables<'members'>, 'id' | 'display_name' | 'avatar_url'>

/**
 * Postgres ne sait pas déclarer un champ de type composite NOT NULL : les types générés
 * sont tous nullables. On vérifie ici les champs toujours remplis par la base.
 */
export function parseQuestion(row: CompositeTypes<'question_summary'>): Question {
  const { id, text, kind, scheduled_date, is_fallback, has_voted, voter_count } = row
  if (
    !id ||
    !text ||
    !kind ||
    !scheduled_date ||
    is_fallback === null ||
    has_voted === null ||
    voter_count === null
  ) {
    throw new Error('Question incomplète renvoyée par la base')
  }
  return {
    id,
    text,
    kind,
    scheduledDate: scheduled_date,
    isFallback: is_fallback,
    authorId: row.author_id,
    authorName: row.author_name,
    authorAvatarUrl: row.author_avatar_url,
    hasVoted: has_voted,
    voterCount: voter_count,
  }
}

export async function fetchTodayQuestion(): Promise<Question | null> {
  const { data, error } = await supabase.rpc('get_today_question')
  if (error) throw error
  const row = data[0]
  return row ? parseQuestion(row) : null
}

export const HISTORY_PAGE_SIZE = 20

/** Jours passés (hors aujourd'hui), du plus récent au plus ancien. */
export async function fetchHistory(before: string | null): Promise<Question[]> {
  const { data, error } = await supabase.rpc('get_history', {
    p_limit: HISTORY_PAGE_SIZE,
    ...(before ? { p_before: before } : {}),
  })
  if (error) throw error
  return data.map(parseQuestion)
}

/** Question publiée d'un jour donné (null si aucune, ou si elle n'est pas encore publiée). */
export async function fetchQuestionByDate(date: string): Promise<Question | null> {
  const { data, error } = await supabase.rpc('get_question', { p_date: date })
  if (error) throw error
  const row = data[0]
  return row ? parseQuestion(row) : null
}

export async function fetchMembers(): Promise<MemberSummary[]> {
  const { data, error } = await supabase
    .from('members')
    .select('id, display_name, avatar_url')
    // Un observateur (admin qui suit le groupe sans en faire partie) n'est jamais candidat.
    .eq('is_observer', false)
    .order('display_name')
  if (error) throw error
  return data
}

export async function fetchPairs(questionId: string): Promise<Pair[]> {
  const { data, error } = await supabase
    .from('question_pairs')
    .select('id, member_a, member_b')
    .eq('question_id', questionId)
  if (error) throw error
  return data
}

/** Votes d'une question : la RLS n'en renvoie aucun tant qu'on n'a pas voté. */
export async function fetchVotes(questionId: string): Promise<Vote[]> {
  const { data, error } = await supabase
    .from('votes')
    .select('voter_id, target_a, target_b, pair_id')
    .eq('question_id', questionId)
    .order('created_at')
  if (error) throw error
  return data
}

export type VoteChoice =
  | { kind: 'single'; memberId: string }
  | { kind: 'pair_free'; memberIds: [string, string] }
  | { kind: 'pair_fixed'; pairId: string }

export type CastVoteError =
  'already_voted' | 'question_not_found' | 'invalid_vote' | 'observer_only' | 'generic'

export class CastVoteFailure extends Error {
  readonly reason: CastVoteError

  constructor(reason: CastVoteError) {
    super(reason)
    this.reason = reason
  }
}

const KNOWN_VOTE_ERRORS: readonly CastVoteError[] = [
  'already_voted',
  'observer_only',
  'question_not_found',
  'invalid_vote',
]

export async function castVote(questionId: string, choice: VoteChoice): Promise<void> {
  const args =
    choice.kind === 'single'
      ? { p_question_id: questionId, p_target_a: choice.memberId }
      : choice.kind === 'pair_free'
        ? {
            p_question_id: questionId,
            p_target_a: choice.memberIds[0],
            p_target_b: choice.memberIds[1],
          }
        : { p_question_id: questionId, p_pair_id: choice.pairId }

  const { error } = await supabase.rpc('cast_vote', args)
  if (error) {
    throw new CastVoteFailure(
      KNOWN_VOTE_ERRORS.find((known) => known === error.message) ?? 'generic',
    )
  }
}
