/**
 * URL au chargement de la page, capturée AVANT l'initialisation du client Supabase
 * (qui peut nettoyer les paramètres de retour OAuth). Doit rester le premier import
 * de main.tsx.
 */
export const initialUrl = {
  search: window.location.search,
  hash: window.location.hash,
} as const
