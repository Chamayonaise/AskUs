/** Détection de la plateforme, en fonctions pures (testables sans navigateur). */

export type Platform = {
  ios: boolean
  /** Ouverte depuis l'écran d'accueil (PWA installée). */
  standalone: boolean
}

type NavigatorLike = { userAgent: string; maxTouchPoints?: number; standalone?: boolean }

export function detectPlatform(
  nav: NavigatorLike,
  matchStandalone: () => boolean = () => false,
): Platform {
  // Les iPad récents se présentent comme un Mac : on les reconnaît à l'écran tactile.
  const ios =
    /iphone|ipad|ipod/i.test(nav.userAgent) ||
    (/macintosh/i.test(nav.userAgent) && (nav.maxTouchPoints ?? 0) > 1)
  return { ios, standalone: nav.standalone === true || matchStandalone() }
}

export function currentPlatform(): Platform {
  return detectPlatform(
    navigator as NavigatorLike,
    () => window.matchMedia?.('(display-mode: standalone)').matches ?? false,
  )
}

/** Clé VAPID (base64url) → octets attendus par pushManager.subscribe. */
export function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const base64 = (value + '='.repeat((4 - (value.length % 4)) % 4))
    .replace(/-/g, '+')
    .replace(/_/g, '/')
  const binary = atob(base64)
  const bytes = new Uint8Array(new ArrayBuffer(binary.length))
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return bytes
}

export function sameKey(a: ArrayBuffer | null | undefined, b: Uint8Array): boolean {
  if (!a || a.byteLength !== b.byteLength) return false
  const view = new Uint8Array(a)
  return view.every((byte, index) => byte === b[index])
}
