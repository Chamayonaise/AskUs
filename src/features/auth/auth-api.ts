import { supabase } from '@/lib/supabase'
import { disablePush } from '@/features/push/push'

/** Chemin interne sûr vers lequel revenir après connexion (évite les redirections ouvertes). */
export function safeNextPath(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) return '/'
  if (raw.startsWith('/login')) return '/'
  return raw
}

/**
 * @param next page où aller une fois connecté
 * @param returnPath page qui reçoit le retour OAuth (/login par défaut, /rejoindre pour une invitation)
 */
export async function signInWithGoogle(
  next: string,
  returnPath: '/login' | '/rejoindre' = '/login',
) {
  const redirectTo = new URL(returnPath, window.location.origin)
  redirectTo.searchParams.set('next', safeNextPath(next))

  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: redirectTo.toString(),
      // Permet de choisir le bon compte Google (celui qui est dans la liste blanche).
      queryParams: { prompt: 'select_account' },
    },
  })
  if (error) throw error
}

export async function signOut() {
  // D'abord désabonner l'appareil (il faut encore la session pour l'oublier en base) :
  // le prochain compte connecté ici ne recevra pas les notifications du précédent.
  await disablePush().catch(() => undefined)
  const { error } = await supabase.auth.signOut()
  if (error) throw error
}

export type LoginError = 'not_invited' | 'generic'

/**
 * Erreur renvoyée par Supabase dans l'URL de retour OAuth (query ou fragment).
 * On ne réaffiche jamais le texte brut de l'URL (n'importe qui peut forger un lien) :
 * on le ramène à un code connu.
 */
export function readLoginError(location: Pick<Location, 'search' | 'hash'>): LoginError | null {
  const params = new URLSearchParams(location.search)
  const hash = new URLSearchParams(location.hash.replace(/^#/, ''))
  const error = params.get('error') ?? hash.get('error')
  if (!error) return null
  const description = params.get('error_description') ?? hash.get('error_description') ?? ''
  return /invit/i.test(description) ? 'not_invited' : 'generic'
}
