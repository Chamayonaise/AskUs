/**
 * Formate une date SQL (YYYY-MM-DD) pour l'affichage : « dimanche 29 novembre ».
 * La date vient de la base (jour de Paris) : on ne la convertit pas en heure locale,
 * on l'affiche telle quelle (calcul en UTC pour éviter tout décalage de fuseau).
 */
export function formatQuestionDate(isoDate: string, options: { withYear?: boolean } = {}): string {
  const [year, month, day] = isoDate.split('-').map(Number)
  if (!year || !month || !day) return isoDate
  return new Intl.DateTimeFormat('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    ...(options.withYear ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, day)))
}
