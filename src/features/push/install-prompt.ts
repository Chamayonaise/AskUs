import { useSyncExternalStore } from 'react'

/**
 * Invite d'installation native (Chrome / Edge / Android). L'événement `beforeinstallprompt`
 * n'arrive qu'une fois, tôt au chargement : `listenForInstallPrompt()` est appelé dans main.tsx
 * et garde l'événement pour le bouton « Installer l'app ». Safari (iOS) ne l'envoie jamais.
 */
type InstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let deferred: InstallPromptEvent | null = null
const listeners = new Set<() => void>()

function emit() {
  for (const listener of listeners) listener()
}

export function listenForInstallPrompt() {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault() // pas de bandeau automatique : on propose l'installation nous-mêmes
    deferred = event as InstallPromptEvent
    emit()
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    emit()
  })
}

export async function promptInstall(): Promise<boolean> {
  const event = deferred
  if (!event) return false
  await event.prompt()
  const { outcome } = await event.userChoice
  deferred = null // l'événement n'est utilisable qu'une fois
  emit()
  return outcome === 'accepted'
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Vrai si le navigateur propose l'installation native. */
export function useCanPromptInstall() {
  return useSyncExternalStore(
    subscribe,
    () => deferred !== null,
    () => false,
  )
}
