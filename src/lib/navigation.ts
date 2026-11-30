/**
 * Recharge entièrement l'app sur `path`. Utilisé après un changement de groupe : tout l'état
 * en mémoire (cache TanStack Query, canaux Realtime, formulaires) appartient à l'ancien groupe,
 * le plus sûr est de repartir de zéro. Isolé ici pour être remplacé dans les tests.
 */
export function reloadApp(path: string) {
  window.location.assign(path)
}
