/// <reference lib="webworker" />
// Service worker (stratégie injectManifest de vite-plugin-pwa) :
// précache de l'app (fonctionne hors ligne pour l'interface), notifications push.
// Les données (API Supabase) ne sont pas mises en cache : elles demandent le réseau.
import { clientsClaim } from 'workbox-core'
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'

declare let self: ServiceWorkerGlobalScope

// Mise à jour automatique : la nouvelle version prend la main dès qu'elle est installée.
self.skipWaiting()
clientsClaim()

cleanupOutdatedCaches()
// oxlint-disable-next-line no-underscore-dangle -- nom imposé par Workbox
precacheAndRoute(self.__WB_MANIFEST)
// SPA : toute navigation sert index.html (comme la réécriture de vercel.json).
registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html')))

type PushPayload = { title?: string; body?: string; url?: string; tag?: string }

function readPayload(event: PushEvent): PushPayload {
  try {
    return (event.data?.json() as PushPayload | undefined) ?? {}
  } catch {
    return { body: event.data?.text() }
  }
}

self.addEventListener('push', (event) => {
  const payload = readPayload(event)
  event.waitUntil(
    self.registration.showNotification(payload.title ?? 'Ask Us', {
      body: payload.body,
      tag: payload.tag ?? 'daily',
      icon: '/pwa-192x192.png',
      data: { url: payload.url ?? '/' },
    }),
  )
})

/** Chemin interne uniquement : une notification ne peut pas ouvrir un autre site. */
function targetUrl(data: unknown): string {
  const raw = typeof data === 'object' && data !== null && 'url' in data ? String(data.url) : '/'
  const url = new URL(raw, self.location.origin)
  return url.origin === self.location.origin ? url.href : self.location.origin + '/'
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = targetUrl(event.notification.data)
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const existing = windows[0]
      if (existing) {
        await existing.focus()
        await existing.navigate(url).catch(() => undefined)
        return
      }
      await self.clients.openWindow(url)
    })(),
  )
})
