import { describe, expect, it } from 'vitest'
import { readLoginError, safeNextPath } from './auth-api'

describe('safeNextPath', () => {
  it.each([
    ['/historique', '/historique'],
    ['/q/2026-11-28?x=1', '/q/2026-11-28?x=1'],
  ])('garde un chemin interne (%s)', (input, expected) => {
    expect(safeNextPath(input)).toBe(expected)
  })

  it.each([
    null,
    '',
    'https://evil.example',
    '//evil.example',
    '/\\evil.example',
    'javascript:alert(1)',
    '/login?next=/x',
  ])('retombe sur / pour une valeur douteuse (%s)', (input) => {
    expect(safeNextPath(input)).toBe('/')
  })
})

describe('readLoginError', () => {
  it('ne signale rien sans paramètre d’erreur', () => {
    expect(readLoginError({ search: '?next=/', hash: '' })).toBeNull()
  })

  it('reconnaît le refus du hook de liste blanche (query)', () => {
    const search =
      '?error=access_denied&error_description=' +
      encodeURIComponent("Cette adresse n'est pas invitée dans Ask Us.")
    expect(readLoginError({ search, hash: '' })).toBe('not_invited')
  })

  it('reconnaît une erreur dans le fragment', () => {
    expect(readLoginError({ search: '', hash: '#error=server_error' })).toBe('generic')
  })

  it('ne relaie jamais un texte arbitraire venu de l’URL', () => {
    const search = '?error=x&error_description=' + encodeURIComponent('Appelez le 0800 000 000')
    expect(readLoginError({ search, hash: '' })).toBe('generic')
  })
})
