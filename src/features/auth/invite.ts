import { supabase } from '@/lib/supabase'
import type { Member } from './useCurrentMember'

/**
 * Lien d'invitation : https://<site>/rejoindre?invitation=<CODE>
 * (pas `?code=`, réservé au retour OAuth de Supabase).
 */
export const INVITE_PARAM = 'invitation'
const STORAGE_KEY = 'askus.invitation'

// Le code doit survivre à l'aller-retour chez Google. Stockage best effort : en
// navigation privée il peut échouer, la page propose alors de saisir le code.
export function rememberInvite(code: string) {
  try {
    sessionStorage.setItem(STORAGE_KEY, code)
  } catch {
    /* stockage indisponible */
  }
}

export function recallInvite(): string | null {
  try {
    return sessionStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}

export function forgetInvite() {
  try {
    sessionStorage.removeItem(STORAGE_KEY)
  } catch {
    /* stockage indisponible */
  }
}

export type JoinError = 'invite_closed' | 'invalid_invite' | 'group_full' | 'generic'

const KNOWN_ERRORS: readonly JoinError[] = ['invite_closed', 'invalid_invite', 'group_full']

export const JOIN_ERROR_MESSAGES: Record<JoinError, string> = {
  invite_closed: "Les invitations sont fermées. Demande à l'admin de te rouvrir l'accès.",
  invalid_invite: "Ce code d'invitation n'est pas valide. Vérifie le lien reçu.",
  group_full: "Le groupe est complet. Demande à l'admin d'augmenter la limite.",
  generic: "Impossible de rejoindre le groupe pour l'instant. Réessaie dans un instant.",
}

export class JoinWithInviteError extends Error {
  readonly reason: JoinError

  constructor(reason: JoinError) {
    super(reason)
    this.reason = reason
  }
}

export async function joinWithInvite(code: string): Promise<Member> {
  const { data, error } = await supabase.rpc('join_with_invite', { p_code: code })
  if (error) {
    const reason = KNOWN_ERRORS.find((known) => known === error.message) ?? 'generic'
    throw new JoinWithInviteError(reason)
  }
  return data
}
