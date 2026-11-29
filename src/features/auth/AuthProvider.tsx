import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState, type ReactNode } from 'react'
import { supabase } from '@/lib/supabase'
import { AuthContext, type AuthState } from './auth-context'

/**
 * Source unique de la session Supabase pour toute l'app.
 * `INITIAL_SESSION` est émis à l'abonnement, après l'échange éventuel du code OAuth
 * présent dans l'URL (PKCE) : tant qu'il n'est pas arrivé, on reste en `loading`.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [state, setState] = useState<AuthState>({ status: 'loading', session: null })

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      // Pas d'appel Supabase asynchrone ici (risque de blocage du client) : on ne fait
      // que mettre à jour l'état.
      setState(session ? { status: 'signed-in', session } : { status: 'signed-out', session: null })
      if (event === 'SIGNED_OUT') queryClient.clear()
    })
    return () => data.subscription.unsubscribe()
  }, [queryClient])

  return <AuthContext value={state}>{children}</AuthContext>
}
