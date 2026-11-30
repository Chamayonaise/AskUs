import type { Tables } from '@/lib/database.types'
import type { Pair, QuestionKind } from '@/lib/results'
import { supabase } from '@/lib/supabase'

export type UpcomingQuestion = Pick<Tables<'questions'>, 'id' | 'text' | 'kind'> & {
  /** Toujours renseignée pour une question programmée (colonne nullable pour la banque de secours). */
  scheduled_date: string
  question_pairs: Pair[]
}

export type CreateError =
  | 'invalid_date'
  | 'date_taken'
  | 'invalid_text'
  | 'invalid_pairs'
  | 'not_editable'
  | 'order_stale'
  | 'generic'

export class CreateFailure extends Error {
  readonly reason: CreateError

  constructor(reason: CreateError) {
    super(reason)
    this.reason = reason
  }
}

const KNOWN: readonly CreateError[] = [
  'invalid_date',
  'date_taken',
  'invalid_text',
  'invalid_pairs',
]

function failure(error: { message: string; code?: string }): CreateFailure {
  // 23514 = violation de contrainte CHECK (longueur du texte lors d'une correction).
  if (error.code === '23514') return new CreateFailure('invalid_text')
  return new CreateFailure(KNOWN.find((known) => known === error.message) ?? 'generic')
}

/** Jour de référence de l'app (Europe/Paris), décidé par la base. */
export async function fetchCurrentDay(): Promise<string> {
  const { data, error } = await supabase.rpc('current_day')
  if (error) throw error
  return data
}

export async function fetchTakenDates(from: string, to: string): Promise<string[]> {
  const { data, error } = await supabase.rpc('taken_dates', { p_from: from, p_to: to })
  if (error) throw error
  return data
}

export async function fetchMyUpcoming(): Promise<UpcomingQuestion[]> {
  const { data, error } = await supabase
    .rpc('my_upcoming_questions')
    .select('id, text, kind, scheduled_date, question_pairs(id, member_a, member_b)')
  if (error) throw error
  return data.flatMap((question) =>
    question.scheduled_date ? [{ ...question, scheduled_date: question.scheduled_date }] : [],
  )
}

export type NewQuestion = {
  text: string
  kind: QuestionKind
  date: string
  pairs: { memberA: string; memberB: string }[]
}

export async function createQuestion(input: NewQuestion): Promise<void> {
  const { error } = await supabase.rpc('create_question', {
    p_text: input.text,
    p_kind: input.kind,
    p_scheduled_date: input.date,
    ...(input.kind === 'pair_fixed'
      ? { p_pairs: input.pairs.map((pair) => ({ member_a: pair.memberA, member_b: pair.memberB })) }
      : {}),
  })
  if (error) throw failure(error)
}

/** Corrige le texte d'une question pas encore publiée (RLS : auteur + date future). */
export async function updateQuestionText(id: string, text: string): Promise<void> {
  const { data, error } = await supabase
    .from('questions')
    .update({ text })
    .eq('id', id)
    .select('id')
  if (error) throw failure(error)
  if (data.length === 0) throw new CreateFailure('not_editable')
}

export async function deleteQuestion(id: string): Promise<void> {
  const { data, error } = await supabase.from('questions').delete().eq('id', id).select('id')
  if (error) throw failure(error)
  if (data.length === 0) throw new CreateFailure('not_editable')
}

/**
 * Nouvel ordre de mes questions à venir : elles gardent ensemble leurs dates, la 1re reçoit
 * la plus proche (RPC `reorder_my_questions`).
 */
export async function reorderMyQuestions(ids: string[]): Promise<void> {
  const { error } = await supabase.rpc('reorder_my_questions', { p_ids: ids })
  if (!error) return
  // Une des questions a été publiée (minuit) ou supprimée entre-temps.
  if (error.message === 'question_not_found') throw new CreateFailure('order_stale')
  throw failure(error)
}

export const CREATE_ERROR_MESSAGES: Record<CreateError, string> = {
  invalid_date: 'Choisis une date à partir de demain.',
  date_taken: 'Cette date vient d’être prise par quelqu’un d’autre. Choisis-en une autre.',
  invalid_text: 'La question doit faire entre 5 et 280 caractères.',
  invalid_pairs:
    'Les binômes ne sont pas valides (2 à 20 binômes, deux personnes différentes, sans doublon).',
  not_editable: 'Cette question est déjà publiée : elle ne peut plus être modifiée.',
  order_stale:
    'Une de tes questions vient d’être publiée ou supprimée : la liste a été mise à jour, réessaie.',
  generic: 'Une erreur est survenue. Vérifie ta connexion et réessaie.',
}
