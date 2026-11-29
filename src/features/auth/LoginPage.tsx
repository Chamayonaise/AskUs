import { lazy, Suspense, useState } from 'react'
import { Navigate, useSearchParams } from 'react-router'
import { SplashScreen } from '@/components/SplashScreen'
import { Button } from '@/components/ui/button'
import { initialUrl } from '@/lib/initial-url'
import { readLoginError, safeNextPath, signInWithGoogle, type LoginError } from './auth-api'
import { useAuth } from './auth-context'
import { GoogleIcon } from './GoogleIcon'
import { NotInvitedPage } from './NotInvitedPage'
import { useCurrentMember } from './useCurrentMember'

// Connexion par mot de passe réservée au dev local (absente du build de prod).
const DevLogin = import.meta.env.DEV ? lazy(() => import('./DevLogin')) : null

const ERROR_MESSAGES: Record<LoginError, string> = {
  not_invited:
    "Ce compte Google n'est pas invité dans Ask Us. Connecte-toi avec l'adresse que tu as donnée à l'admin.",
  generic: 'La connexion a échoué. Réessaie dans un instant.',
}

export function LoginPage() {
  const auth = useAuth()
  const member = useCurrentMember()
  const [searchParams] = useSearchParams()
  const next = safeNextPath(searchParams.get('next'))

  const [error, setError] = useState<LoginError | null>(() => readLoginError(initialUrl))
  const [redirecting, setRedirecting] = useState(false)

  if (auth.status === 'loading') return <SplashScreen />

  if (auth.status === 'signed-in') {
    if (member.isPending) return <SplashScreen />
    if (member.data) return <Navigate to={next} replace />
    return <NotInvitedPage email={auth.session.user.email} />
  }

  async function handleGoogle() {
    setError(null)
    setRedirecting(true)
    try {
      await signInWithGoogle(next)
    } catch {
      setRedirecting(false)
      setError('generic')
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-10 px-4 py-10">
      <header className="flex flex-col items-center gap-3 text-center">
        <span className="flex size-16 items-center justify-center rounded-2xl bg-primary text-4xl font-extrabold text-primary-foreground">
          ?
        </span>
        <h1 className="text-4xl font-extrabold tracking-tight">Ask Us</h1>
        <p className="text-muted-foreground">Une question par jour. Qui est le plus susceptible…</p>
      </header>

      <div className="flex flex-col gap-4">
        {error && (
          <p
            role="alert"
            className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
          >
            {ERROR_MESSAGES[error]}
          </p>
        )}

        <Button
          size="lg"
          variant="outline"
          className="h-12 gap-3 text-base"
          disabled={redirecting}
          onClick={() => void handleGoogle()}
        >
          <GoogleIcon />
          {redirecting ? 'Redirection…' : 'Se connecter avec Google'}
        </Button>

        <p className="text-center text-xs text-muted-foreground">
          Réservé au groupe : seuls les comptes invités peuvent entrer.
        </p>
      </div>

      {DevLogin && (
        <Suspense>
          <DevLogin />
        </Suspense>
      )}
    </div>
  )
}
