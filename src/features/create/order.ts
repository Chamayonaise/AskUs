/** Déplace l'élément d'indice `from` à l'indice `to` (copie ; indices hors limites : liste inchangée). */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list]
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return next
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item as T)
  return next
}

/**
 * Même règle que la RPC `reorder_my_questions` : les questions gardent ensemble les dates
 * qu'elles occupent, la i-ème reçoit la i-ème plus proche.
 */
export function assignDates<T extends { scheduled_date: string }>(ordered: readonly T[]): T[] {
  const dates = ordered.map((item) => item.scheduled_date).toSorted()
  return ordered.map((item, index) => ({
    ...item,
    scheduled_date: dates[index] ?? item.scheduled_date,
  }))
}
