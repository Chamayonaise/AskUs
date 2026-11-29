import { describe, expect, it } from 'vitest'
import { base64UrlToBytes, detectPlatform, sameKey } from './platform'

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
const IPAD_AS_MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'
const ANDROID =
  'Mozilla/5.0 (Linux; Android 15; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36'

describe('detectPlatform', () => {
  it('reconnaît iPhone et iPad (même déguisé en Mac)', () => {
    expect(detectPlatform({ userAgent: IPHONE }).ios).toBe(true)
    expect(detectPlatform({ userAgent: IPAD_AS_MAC, maxTouchPoints: 5 }).ios).toBe(true)
    expect(detectPlatform({ userAgent: IPAD_AS_MAC, maxTouchPoints: 0 }).ios).toBe(false)
    expect(detectPlatform({ userAgent: ANDROID }).ios).toBe(false)
  })

  it('app installée : navigator.standalone (iOS) ou display-mode standalone', () => {
    expect(detectPlatform({ userAgent: IPHONE, standalone: true }).standalone).toBe(true)
    expect(detectPlatform({ userAgent: ANDROID }, () => true).standalone).toBe(true)
    expect(detectPlatform({ userAgent: ANDROID }, () => false).standalone).toBe(false)
  })
})

describe('clés VAPID', () => {
  it('décode le base64url et compare les clés', () => {
    const bytes = base64UrlToBytes('AQID_-8')
    expect([...bytes]).toEqual([1, 2, 3, 255, 239])
    expect(sameKey(bytes.buffer, bytes)).toBe(true)
    expect(sameKey(new Uint8Array([1, 2, 3, 255, 0]).buffer, bytes)).toBe(false)
    expect(sameKey(null, bytes)).toBe(false)
  })
})
