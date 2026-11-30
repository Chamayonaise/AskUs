import type { MemberCount } from './api'

/** Les premiers ex aequo d'une liste triée par votes décroissants (fans, cibles). */
export function topTied(list: readonly MemberCount[]): MemberCount[] {
  const best = list[0]?.votes
  return best ? list.filter((entry) => entry.votes === best) : []
}

/** « Alice », « Alice et Bob », « Alice, Bob et Chloé ». */
export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} et ${names.at(-1)}`
}

export const plural = (count: number, word: string) => `${count} ${word}${count > 1 ? 's' : ''}`

/** Part des votes qui vont au gagnant, en pourcentage arrondi (null sans vote comparable). */
export function consensusPercent({ agreed, counted }: { agreed: number; counted: number }) {
  return counted === 0 ? null : Math.round((agreed / counted) * 100)
}

/** Petit titre pour le consensus, seulement avec assez de votes pour que ça veuille dire quelque chose. */
export function consensusTitle(consensus: { agreed: number; counted: number }): string | null {
  const percent = consensusPercent(consensus)
  if (percent === null || consensus.counted < 5) return null
  if (percent >= 70) return 'Dans le sens du vent'
  if (percent <= 30) return 'Esprit rebelle'
  return null
}
