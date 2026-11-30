import { describe, expect, it } from 'vitest'
import { assignDates, moveItem } from './order'

describe('moveItem', () => {
  it('déplace vers le haut et vers le bas', () => {
    expect(moveItem(['a', 'b', 'c', 'd'], 2, 0)).toEqual(['c', 'a', 'b', 'd'])
    expect(moveItem(['a', 'b', 'c', 'd'], 0, 3)).toEqual(['b', 'c', 'd', 'a'])
    expect(moveItem(['a', 'b', 'c'], 1, 2)).toEqual(['a', 'c', 'b'])
  })

  it('indices hors limites : liste inchangée (copie)', () => {
    const list = ['a', 'b']
    expect(moveItem(list, 0, 2)).toEqual(['a', 'b'])
    expect(moveItem(list, -1, 0)).toEqual(['a', 'b'])
    expect(moveItem(list, 1, 1)).not.toBe(list)
  })
})

describe('assignDates', () => {
  it('la i-ème question reçoit la i-ème date la plus proche', () => {
    const ordered = [
      { id: 'c', scheduled_date: '2026-12-20' },
      { id: 'a', scheduled_date: '2026-12-03' },
      { id: 'b', scheduled_date: '2026-12-10' },
    ]
    expect(assignDates(ordered)).toEqual([
      { id: 'c', scheduled_date: '2026-12-03' },
      { id: 'a', scheduled_date: '2026-12-10' },
      { id: 'b', scheduled_date: '2026-12-20' },
    ])
  })
})
