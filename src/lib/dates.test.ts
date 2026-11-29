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

describe('calcul de dates', () => {
  it('addDays traverse les mois, les années et le changement d’heure', async () => {
    const { addDays } = await import('./dates')
    expect(addDays('2026-11-29', 3)).toBe('2026-12-02')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2027-03-27', 2)).toBe('2027-03-29')
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28')
  })

  it('addMonths, lastDayOfMonth et formatMonth', async () => {
    const { addMonths, formatMonth, lastDayOfMonth } = await import('./dates')
    expect(addMonths('2026-12', 1)).toBe('2027-01')
    expect(addMonths('2027-01', -1)).toBe('2026-12')
    expect(lastDayOfMonth('2028-02')).toBe('2028-02-29')
    expect(formatMonth('2026-12')).toBe('décembre 2026')
  })

  it('monthGrid : semaines du lundi au dimanche', async () => {
    const { monthGrid } = await import('./dates')
    const grid = monthGrid('2026-12') // le 1er décembre 2026 est un mardi
    expect(grid[0]).toEqual([
      null,
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
    ])
    expect(grid.at(-1)).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      null,
      null,
      null,
    ])
    expect(grid.flat().filter(Boolean)).toHaveLength(31)
  })

  it('firstFreeDay : saute les jours pris, null si tout est pris', async () => {
    const { firstFreeDay } = await import('./dates')
    const taken = new Set(['2026-11-30', '2026-12-01', '2026-12-03'])
    expect(firstFreeDay('2026-11-30', '2026-12-31', taken)).toBe('2026-12-02')
    expect(firstFreeDay('2026-12-02', '2026-12-31', taken)).toBe('2026-12-02')
    expect(firstFreeDay('2026-11-30', '2026-12-01', taken)).toBeNull()
    // Passage d'année.
    expect(firstFreeDay('2026-12-31', '2027-01-02', new Set(['2026-12-31']))).toBe('2027-01-01')
  })
})
