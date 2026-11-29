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

// ---------------------------------------------------------------------------
// Calcul sur des dates SQL (YYYY-MM-DD), sans fuseau : le point de départ est toujours
// le jour renvoyé par la base (current_day), jamais l'horloge du téléphone.
// ---------------------------------------------------------------------------

function toUtc(isoDate: string): Date {
  const [year = 0, month = 1, day = 1] = isoDate.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day))
}

function toIso(date: Date): string {
  return date.toISOString().slice(0, 10)
}

export function addDays(isoDate: string, days: number): string {
  const date = toUtc(isoDate)
  date.setUTCDate(date.getUTCDate() + days)
  return toIso(date)
}

/** Premier jour de [from, to] absent de `taken`, ou null si tout est pris. */
export function firstFreeDay(from: string, to: string, taken: ReadonlySet<string>): string | null {
  for (let day = from; day <= to; day = addDays(day, 1)) {
    if (!taken.has(day)) return day
  }
  return null
}

/** Mois au format YYYY-MM. */
export function monthOf(isoDate: string): string {
  return isoDate.slice(0, 7)
}

export function addMonths(month: string, count: number): string {
  const date = toUtc(`${month}-01`)
  date.setUTCMonth(date.getUTCMonth() + count)
  return toIso(date).slice(0, 7)
}

export function formatMonth(month: string): string {
  return new Intl.DateTimeFormat('fr-FR', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(toUtc(`${month}-01`))
}

/**
 * Grille d'un mois, semaines commençant le lundi. Les cases hors du mois valent null.
 */
export function monthGrid(month: string): (string | null)[][] {
  const first = toUtc(`${month}-01`)
  const offset = (first.getUTCDay() + 6) % 7 // lundi = 0
  const daysInMonth = new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
  ).getUTCDate()

  const cells: (string | null)[] = [
    ...Array.from({ length: offset }, () => null),
    ...Array.from(
      { length: daysInMonth },
      (_, index) => `${month}-${String(index + 1).padStart(2, '0')}`,
    ),
  ]
  while (cells.length % 7 !== 0) cells.push(null)

  return Array.from({ length: cells.length / 7 }, (_, week) => cells.slice(week * 7, week * 7 + 7))
}

export function lastDayOfMonth(month: string): string {
  return addDays(`${addMonths(month, 1)}-01`, -1)
}
