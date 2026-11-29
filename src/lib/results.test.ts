import { describe, expect, it } from 'vitest'
import { computeResults, type Vote } from './results'

const vote = (
  voter: string,
  a: string | null,
  b: string | null = null,
  pair: string | null = null,
): Vote => ({
  voter_id: voter,
  target_a: a,
  target_b: b,
  pair_id: pair,
})

describe('computeResults', () => {
  it('single : compte, trie et calcule les parts', () => {
    const results = computeResults('single', [
      vote('v1', 'bob'),
      vote('v2', 'bob'),
      vote('v3', 'alice'),
      vote('v4', 'bob'),
    ])
    expect(results.total).toBe(4)
    expect(results.entries.map((e) => [e.key, e.count, e.share, e.rank])).toEqual([
      ['bob', 3, 0.75, 1],
      ['alice', 1, 0.25, 2],
    ])
    expect(results.entries[0]?.voterIds).toEqual(['v1', 'v2', 'v4'])
  })

  it('aucun vote : résultat vide', () => {
    expect(computeResults('single', [])).toEqual({ total: 0, entries: [] })
  })

  it('égalités : classement olympique et départage par tieBreak', () => {
    const results = computeResults(
      'single',
      [vote('v1', 'zoe'), vote('v2', 'alice'), vote('v3', 'max'), vote('v4', 'max')],
      [],
      (a, b) => (a[0] ?? '').localeCompare(b[0] ?? ''),
    )
    expect(results.entries.map((e) => [e.key, e.rank, e.tied])).toEqual([
      ['max', 1, false],
      ['alice', 2, true],
      ['zoe', 2, true],
    ])
  })

  it('pair_free : A + B et B + A forment le même binôme', () => {
    const results = computeResults('pair_free', [
      vote('v1', 'a', 'b'),
      vote('v2', 'b', 'a'),
      vote('v3', 'a', 'c'),
    ])
    expect(results.entries.map((e) => [e.key, e.memberIds, e.count])).toEqual([
      ['a|b', ['a', 'b'], 2],
      ['a|c', ['a', 'c'], 1],
    ])
  })

  it('pair_fixed : agrège par binôme prédéfini', () => {
    const pairs = [
      { id: 'p1', member_a: 'a', member_b: 'b' },
      { id: 'p2', member_a: 'c', member_b: 'd' },
    ]
    const results = computeResults(
      'pair_fixed',
      [vote('v1', null, null, 'p2'), vote('v2', null, null, 'p2'), vote('v3', null, null, 'p1')],
      pairs,
    )
    expect(results.entries.map((e) => [e.key, e.memberIds, e.count])).toEqual([
      ['p2', ['c', 'd'], 2],
      ['p1', ['a', 'b'], 1],
    ])
  })

  it('ignore les votes incomplets ou incohérents avec le type', () => {
    const results = computeResults(
      'pair_fixed',
      [vote('v1', 'a'), vote('v2', null, null, 'inconnu'), vote('v3', null, null, 'p1')],
      [{ id: 'p1', member_a: 'a', member_b: 'b' }],
    )
    expect(results.total).toBe(1)
    expect(computeResults('pair_free', [vote('v1', 'a')]).total).toBe(0)
  })
})
