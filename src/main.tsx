// Doit rester le premier import : capture l'URL de retour OAuth avant que le client
// Supabase ne la nettoie.
import '@/lib/initial-url'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from '@/app/App'
import './index.css'

const root = document.getElementById('root')
if (!root) throw new Error('Élément #root introuvable')

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
