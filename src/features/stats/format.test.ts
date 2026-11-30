import { describe, expect, it } from 'vitest'
import { consensusPercent, consensusTitle, joinNames, topTied } from './format'

describe('topTied', () => {
  it('garde les premiers ex aequo', () => {
    expect(
      topTied([
        { member_id: 'a', votes: 3 },
        { member_id: 'b', votes: 3 },
        { member_id: 'c', votes: 1 },
      ]).map((entry) => entry.member_id),
    ).toEqual(['a', 'b'])
  })

  it('liste vide', () => {
    expect(topTied([])).toEqual([])
  })
})

describe('joinNames', () => {
  it('joint les prénoms à la française', () => {
    expect(joinNames([])).toBe('')
    expect(joinNames(['Alice'])).toBe('Alice')
    expect(joinNames(['Alice', 'Bob'])).toBe('Alice et Bob')
    expect(joinNames(['Alice', 'Bob', 'Chloé'])).toBe('Alice, Bob et Chloé')
  })
})

describe('consensus', () => {
  it('pourcentage arrondi, null sans vote comparable', () => {
    expect(consensusPercent({ agreed: 2, counted: 3 })).toBe(67)
    expect(consensusPercent({ agreed: 0, counted: 0 })).toBeNull()
  })

  it('titre seulement aux extrêmes et avec assez de votes', () => {
    expect(consensusTitle({ agreed: 4, counted: 4 })).toBeNull()
    expect(consensusTitle({ agreed: 8, counted: 10 })).toBe('Dans le sens du vent')
    expect(consensusTitle({ agreed: 2, counted: 10 })).toBe('Esprit rebelle')
    expect(consensusTitle({ agreed: 5, counted: 10 })).toBeNull()
  })
})
