import { Navigate, Outlet, useLocation } from 'react-router'
import { SplashScreen } from '@/components/SplashScreen'
import { useAuth } from './auth-context'
import { NotInvitedPage } from './NotInvitedPage'
import { useCurrentMember } from './useCurrentMember'

/**
 * Garde des pages réservées aux membres. C'est du confort d'interface : la vraie
 * protection est la RLS (un compte non membre ne lit rien en base).
 */
export function RequireMember() {
  const auth = useAuth()
  const location = useLocation()
  const member = useCurrentMember()

  if (auth.status === 'loading') return <SplashScreen />

  if (auth.status === 'signed-out') {
    const next = location.pathname + location.search
    return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />
  }

  if (member.isPending) return <SplashScreen />
  if (member.isError || !member.data) return <NotInvitedPage email={auth.session.user.email} />

  return <Outlet />
}
