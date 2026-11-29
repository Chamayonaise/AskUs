import { supabase } from '@/lib/supabase'
import { base64UrlToBytes, currentPlatform, sameKey } from './platform'

/**
 * État des notifications sur CET appareil.
 * - unsupported : navigateur sans Web Push, ou clé VAPID absente de la configuration ;
 * - ios-install : iPhone/iPad hors PWA installée (iOS n'autorise le push qu'à l'app installée) ;
 * - denied      : l'utilisateur a bloqué les notifications pour le site ;
 * - off / on    : pas abonné / abonné.
 */
export type PushStatus = 'unsupported' | 'ios-install' | 'denied' | 'off' | 'on'

export type PushError = 'denied' | 'dismissed' | 'generic'

export class PushFailure extends Error {
  readonly reason: PushError

  constructor(reason: PushError) {
    super(reason)
    this.reason = reason
  }
}

export const PUSH_ERROR_MESSAGES: Record<PushError, string> = {
  denied: 'Notifications bloquées : autorise-les pour ce site dans les réglages du navigateur.',
  dismissed: 'Tu n’as pas encore autorisé les notifications.',
  generic: 'Impossible d’activer les notifications. Réessaie plus tard.',
}

// Validée avec le reste de l'env dans src/lib/env.ts (chargé par src/lib/supabase.ts).
const vapidKey = (import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined) || null

function browserSupportsPush() {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  )
}

/** Le service worker de l'app (absent en développement : il n'existe qu'au build). */
async function registration(): Promise<ServiceWorkerRegistration | null> {
  return (await navigator.serviceWorker.getRegistration()) ?? null
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = await registration()
  return reg ? reg.pushManager.getSubscription() : null
}

export async function getPushStatus(): Promise<PushStatus> {
  if (!vapidKey) return 'unsupported'
  const platform = currentPlatform()
  if (platform.ios && !platform.standalone) return 'ios-install'
  if (!browserSupportsPush()) return 'unsupported'
  // Pas de service worker (développement, ou enregistrement pas encore fait) : rien à proposer.
  if (!(await registration())) return 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  if (Notification.permission !== 'granted') return 'off'
  return (await currentSubscription()) ? 'on' : 'off'
}

async function saveSubscription(subscription: PushSubscription) {
  const keys = subscription.toJSON().keys ?? {}
  const { error } = await supabase.rpc('save_push_subscription', {
    p_endpoint: subscription.endpoint,
    p_p256dh: keys.p256dh ?? '',
    p_auth: keys.auth ?? '',
    p_user_agent: navigator.userAgent,
  })
  if (error) throw new PushFailure('generic')
}

/** Demande l'autorisation, abonne l'appareil et l'enregistre pour le membre connecté. */
export async function enablePush(): Promise<void> {
  if (!vapidKey || !browserSupportsPush()) throw new PushFailure('generic')
  const reg = await registration()
  if (!reg) throw new PushFailure('generic')

  const permission = await Notification.requestPermission()
  if (permission === 'denied') throw new PushFailure('denied')
  if (permission !== 'granted') throw new PushFailure('dismissed')

  const key = base64UrlToBytes(vapidKey)
  let subscription = await reg.pushManager.getSubscription()
  // Abonnement créé avec une ancienne clé VAPID : il faut le refaire.
  if (subscription && !sameKey(subscription.options.applicationServerKey, key)) {
    await subscription.unsubscribe()
    subscription = null
  }
  subscription ??= await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: key,
  })
  await saveSubscription(subscription)
}

/** Désabonne cet appareil (et l'oublie en base). */
export async function disablePush(): Promise<void> {
  const subscription = browserSupportsPush() ? await currentSubscription() : null
  if (!subscription) return
  await supabase.from('push_subscriptions').delete().eq('endpoint', subscription.endpoint)
  await subscription.unsubscribe()
}

/**
 * Au lancement : réenregistre l'abonnement existant (le navigateur a pu changer ses clés,
 * ou un autre membre s'est servi de l'appareil). Silencieux en cas d'échec.
 */
export async function syncPushSubscription(): Promise<void> {
  try {
    if ((await getPushStatus()) !== 'on') return
    const subscription = await currentSubscription()
    if (subscription) await saveSubscription(subscription)
  } catch {
    // Pas grave : on réessaiera au prochain lancement.
  }
}
