// Doit rester le premier import : capture l'URL de retour OAuth avant que le client
// Supabase ne la nettoie.
import '@/lib/initial-url'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import { App } from '@/app/App'
import { listenForInstallPrompt } from '@/features/push/install-prompt'
import './index.css'

const root = document.getElementById('root')
if (!root) throw new Error('Élément #root introuvable')

// Service worker (build de prod uniquement) : app installable, notifications push.
registerSW({ immediate: true })
listenForInstallPrompt()

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
