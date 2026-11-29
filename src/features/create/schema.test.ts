import { describe, expect, it } from 'vitest'
import { newQuestionSchema } from './schema'

const base = {
  text: 'Qui ronfle le plus ?',
  kind: 'single' as const,
  date: '2026-12-05',
  pairs: [],
}
const issues = (value: unknown) =>
  newQuestionSchema
    .safeParse(value)
    .error?.issues.map((issue) => [issue.path.join('.'), issue.message]) ?? []

describe('newQuestionSchema', () => {
  it('accepte une question simple et nettoie le texte', () => {
    expect(newQuestionSchema.parse({ ...base, text: '  Qui ronfle ?  ' }).text).toBe('Qui ronfle ?')
  })

  it('texte trop court ou trop long, date manquante', () => {
    expect(issues({ ...base, text: 'Hein' })).toEqual([['text', 'Au moins 5 caractères.']])
    expect(issues({ ...base, text: 'a'.repeat(281) })).toEqual([
      ['text', '280 caractères maximum.'],
    ])
    expect(issues({ ...base, date: '' })).toEqual([['date', 'Choisis une date.']])
  })

  it('binômes imposés : nombre, personnes différentes, sans doublon (ordre indifférent)', () => {
    const pair = (memberA: string, memberB: string) => ({ memberA, memberB })
    expect(issues({ ...base, kind: 'pair_fixed', pairs: [pair('a', 'b')] })).toEqual([
      ['pairs', 'Entre 2 et 20 binômes.'],
    ])
    expect(issues({ ...base, kind: 'pair_fixed', pairs: [pair('a', 'a'), pair('b', '')] })).toEqual(
      [
        ['pairs.0', 'Deux personnes différentes.'],
        ['pairs.1', 'Choisis deux personnes.'],
      ],
    )
    expect(
      issues({ ...base, kind: 'pair_fixed', pairs: [pair('a', 'b'), pair('b', 'a')] }),
    ).toEqual([['pairs.1', 'Ce binôme est déjà dans la liste.']])
    expect(
      issues({ ...base, kind: 'pair_fixed', pairs: [pair('a', 'b'), pair('c', 'd')] }),
    ).toEqual([])
  })

  it('les binômes sont ignorés pour les autres types', () => {
    expect(issues({ ...base, kind: 'pair_free', pairs: [{ memberA: '', memberB: '' }] })).toEqual(
      [],
    )
  })
})
