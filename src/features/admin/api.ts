import type { Tables } from '@/lib/database.types'
import type { QuestionKind } from '@/lib/results'
import { supabase } from '@/lib/supabase'

export type AdminOverview = {
  memberCount: number
  linkedCount: number
  inviteCode: string | null
  inviteMaxMembers: number | null
  fallbackRemaining: number
  fallbackUsed: number
  upcomingCount: number
  /** Premier jour à venir sans question (null si toute l'année est prise). */
  nextFreeDay: string | null
  lastTickAt: string | null
  lastTickStatus: string | null
}

export type AdminMember = Tables<'members'>
/** Question de la banque de secours commune, pas encore tirée par mon groupe actif. */
export type FallbackQuestion = Pick<Tables<'questions'>, 'id' | 'text' | 'kind'>

export type CalendarDay = {
  day: string
  /** null : aucune question (banque de secours vide). */
  questionId: string | null
  text: string | null
  kind: QuestionKind | null
  isFallback: boolean
  /** Question de la banque réservée pour ce jour, pas encore publiée. */
  planned: boolean
  authorName: string | null
}

export type AdminError =
  | 'not_admin'
  | 'question_not_found'
  | 'invalid_date'
  | 'invalid_text'
  | 'invalid_kind'
  | 'invalid_max_members'
  | 'fallback_not_found'
  | 'email_taken'
  | 'invalid_member'
  | 'has_history'
  | 'generic'

export class AdminFailure extends Error {
  readonly reason: AdminError

  constructor(reason: AdminError) {
    super(reason)
    this.reason = reason
  }
}

const KNOWN: readonly AdminError[] = [
  'not_admin',
  'question_not_found',
  'invalid_date',
  'invalid_text',
  'invalid_kind',
  'invalid_max_members',
  'fallback_not_found',
]

function failure(error: { message: string; code?: string }): AdminFailure {
  const known = KNOWN.find((key) => key === error.message)
  if (known) return new AdminFailure(known)
  // Écritures directes sur members (protégées par la RLS et les contraintes).
  if (error.code === '23505') return new AdminFailure('email_taken')
  if (error.code === '23514') return new AdminFailure('invalid_member')
  if (error.code === '23503') return new AdminFailure('has_history')
  return new AdminFailure('generic')
}

export const ADMIN_ERROR_MESSAGES: Record<AdminError, string> = {
  not_admin: "Cette action est réservée à l'admin.",
  question_not_found: "Cette question n'est plus modifiable (déjà publiée ou supprimée).",
  invalid_date: 'Ce jour a déjà sa question.',
  invalid_text: 'Chaque question doit faire entre 5 et 280 caractères.',
  invalid_kind: 'La banque de secours ne prend pas de binômes imposés.',
  invalid_max_members: 'Le nombre maximum de membres doit être entre 1 et 100.',
  fallback_not_found: "Cette question n'existe plus ou a déjà été utilisée.",
  email_taken: 'Cette adresse est déjà dans le groupe.',
  invalid_member: 'Adresse email ou nom invalide (nom : 1 à 40 caractères).',
  has_history:
    'Ce membre a déjà participé (question posée, vote reçu ou binôme) : il ne peut plus être supprimé.',
  generic: 'Une erreur est survenue. Réessaie.',
}

export async function fetchOverview(): Promise<AdminOverview> {
  const { data, error } = await supabase.rpc('admin_overview').single()
  if (error) throw failure(error)
  // Les types générés pour RETURNS TABLE ne sont pas nullables : on remet les vrais types.
  const row = data as { [K in keyof typeof data]: (typeof data)[K] | null }
  return {
    memberCount: row.member_count ?? 0,
    linkedCount: row.linked_count ?? 0,
    inviteCode: row.invite_code,
    inviteMaxMembers: row.invite_max_members,
    fallbackRemaining: row.fallback_remaining ?? 0,
    fallbackUsed: row.fallback_used ?? 0,
    upcomingCount: row.upcoming_count ?? 0,
    nextFreeDay: row.next_free_day,
    lastTickAt: row.last_tick_at,
    lastTickStatus: row.last_tick_status,
  }
}

export async function openInvitations(maxMembers: number | null): Promise<string> {
  const { data, error } = await supabase.rpc(
    'admin_open_invitations',
    maxMembers === null ? {} : { p_max_members: maxMembers },
  )
  if (error) throw failure(error)
  return data
}

export async function closeInvitations(): Promise<number> {
  const { data, error } = await supabase.rpc('admin_close_invitations')
  if (error) throw failure(error)
  return data
}

export async function fetchAdminMembers(): Promise<AdminMember[]> {
  const { data, error } = await supabase.from('members').select('*').order('display_name')
  if (error) throw failure(error)
  return data
}

/** Sans email : profil en attente, revendiqué plus tard via le lien d'invitation. */
export async function addMember(email: string, displayName: string): Promise<void> {
  const { error } = await supabase
    .from('members')
    .insert({ email: email.trim().toLowerCase() || null, display_name: displayName.trim() })
  if (error) throw failure(error)
}

export async function renameMember(id: string, displayName: string): Promise<void> {
  const { error } = await supabase
    .from('members')
    .update({ display_name: displayName.trim() })
    .eq('id', id)
  if (error) throw failure(error)
}

export async function deleteMember(id: string): Promise<void> {
  const { data, error } = await supabase.from('members').delete().eq('id', id).select('id')
  if (error) throw failure(error)
  // 0 ligne : la RLS a refusé (par exemple, son propre profil).
  if (data.length === 0) throw new AdminFailure('not_admin')
}

export async function fetchFallbackBank(): Promise<FallbackQuestion[]> {
  const { data, error } = await supabase.rpc('admin_fallback_bank')
  if (error) throw failure(error)
  return data.map(({ id, text, kind }) => ({ id, text, kind }))
}

export async function addFallbackQuestions(texts: string[], kind: QuestionKind): Promise<number> {
  const { data, error } = await supabase.rpc('admin_add_fallback_questions', {
    p_texts: texts,
    p_kind: kind,
  })
  if (error) throw failure(error)
  return data
}

export async function updateFallback(id: string, text: string): Promise<void> {
  const { error } = await supabase.rpc('admin_update_fallback', { p_id: id, p_text: text })
  if (error) throw failure(error)
}

export async function deleteFallback(id: string): Promise<void> {
  const { error } = await supabase.rpc('admin_delete_fallback', { p_id: id })
  if (error) throw failure(error)
}

export async function fetchCalendar(days = 30): Promise<CalendarDay[]> {
  const { data, error } = await supabase.rpc('admin_calendar', { p_days: days })
  if (error) throw failure(error)
  // Types générés de RETURNS TABLE non nullables : un jour peut être sans question.
  return data.map((row) => {
    const r = row as { [K in keyof typeof row]: (typeof row)[K] | null }
    return {
      day: row.day,
      questionId: r.question_id,
      text: r.text,
      kind: r.kind,
      isFallback: r.is_fallback ?? false,
      planned: r.planned ?? false,
      authorName: r.author_name,
    }
  })
}

export async function updateQuestionText(id: string, text: string): Promise<void> {
  const { error } = await supabase.rpc('admin_update_question', { p_id: id, p_text: text })
  if (error) throw failure(error)
}

export async function rerollFallback(day: string): Promise<void> {
  const { error } = await supabase.rpc('admin_reroll_fallback', { p_day: day })
  if (error) throw failure(error)
}
