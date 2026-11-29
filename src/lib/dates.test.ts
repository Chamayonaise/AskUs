import { describe, expect, it } from 'vitest'
import { formatQuestionDate } from './dates'

describe('formatQuestionDate', () => {
  it('affiche le jour en toutes lettres, sans décalage de fuseau', () => {
    expect(formatQuestionDate('2026-11-29')).toBe('dimanche 29 novembre')
    expect(formatQuestionDate('2026-03-29')).toBe('dimanche 29 mars') // passage à l'heure d'été
  })

  it('peut afficher l’année', () => {
    expect(formatQuestionDate('2027-01-01', { withYear: true })).toBe('vendredi 1 janvier 2027')
  })

  it('renvoie la valeur brute si elle est invalide', () => {
    expect(formatQuestionDate('pas-une-date')).toBe('pas-une-date')
  })
})
