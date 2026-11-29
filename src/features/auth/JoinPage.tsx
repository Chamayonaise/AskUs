import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Navigate, useSearchParams } from 'react-router'
import { SplashScreen } from '@/components/SplashScreen'
import { Button } from '@/components/ui/button'
import { initialUrl } from '@/lib/initial-url'
import { readLoginError, signInWithGoogle, signOut } from './auth-api'
import { useAuth } from './auth-context'
import { GoogleIcon } from './GoogleIcon'
import {
  forgetInvite,
  INVITE_PARAM,
  JOIN_ERROR_MESSAGES,
  joinWithInvite,
  JoinWithInviteError,
  recallInvite,
  rememberInvite,
} from './invite'
import { currentMemberKey, useCurrentMember } from './useCurrentMember'

/**
 * /rejoindre?invitation=CODE : connexion Google puis création du profil membre.
 * Le code est gardé en sessionStorage pendant l'aller-retour chez Google.
 */
export function JoinPage() {
  const auth = useAuth()
  const member = useCurrentMember()
  const queryClient = useQueryClient()
  const [searchParams] = useSearchParams()
  const urlCode = searchParams.get(INVITE_PARAM)

  const [code, setCode] = useState(() => urlCode ?? recallInvite() ?? '')
  const [oauthError] = useState(() => readLoginError(initialUrl))
  const [redirecting, setRedirecting] = useState(false)

  const userId = auth.session?.user.id
  const join = useMutation({
    mutationFn: joinWithInvite,
    onSuccess: (joined) => {
      forgetInvite()
      queryClient.setQueryData(currentMemberKey(userId), joined)
    },
  })

  useEffect(() => {
    if (urlCode) rememberInvite(urlCode)
  }, [urlCode])

  // Retour de Google : connecté, pas encore membre, code connu -> on rejoint une fois.
  const autoJoinTried = useRef(false)
  const isNonMember = auth.status === 'signed-in' && member.isSuccess && member.data === null
  useEffect(() => {
    if (isNonMember && code && !autoJoinTried.current) {
      autoJoinTried.current = true
      join.mutate(code.trim())
    }
  }, [isNonMember, code, join])

  if (auth.status === 'loading') return <SplashScreen />
  if (auth.status === 'signed-in' && member.data) return <Navigate to="/" replace />
  if (auth.status === 'signed-in' && (member.isPending || join.isPending || join.isSuccess)) {
    return <SplashScreen />
  }

  const joinError =
    join.error instanceof JoinWithInviteError ? join.error.reason : join.error ? 'generic' : null
  const showCodeInput = !urlCode || joinError === 'invalid_invite'

  async function handleGoogle() {
    rememberInvite(code.trim())
    setRedirecting(true)
    try {
      await signInWithGoogle('/', '/rejoindre')
    } catch {
      setRedirecting(false)
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (auth.status === 'signed-in') join.mutate(code.trim())
    else void handleGoogle()
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-8 px-4 py-10">
      <header className="flex flex-col items-center gap-3 text-center">
        <span className="flex size-16 items-center justify-center rounded-2xl bg-primary text-4xl font-extrabold text-primary-foreground">
          ?
        </span>
        <h1 className="text-3xl font-extrabold tracking-tight">Rejoindre Ask Us</h1>
        <p className="text-muted-foreground">
          Tu as été invité dans le groupe. Connecte-toi avec Google pour créer ton profil.
        </p>
      </header>

      <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
        {(joinError || oauthError) && (
          <p
            role="alert"
            className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
          >
            {joinError
              ? JOIN_ERROR_MESSAGES[joinError]
              : oauthError === 'not_invited'
                ? JOIN_ERROR_MESSAGES.invite_closed
                : JOIN_ERROR_MESSAGES.generic}
          </p>
        )}

        {showCodeInput && (
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Code d'invitation
            <input
              value={code}
              onChange={(event) => setCode(event.target.value)}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              required
              className="h-11 rounded-lg border bg-background px-3 font-mono text-base tracking-widest uppercase outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            />
          </label>
        )}

        {auth.status === 'signed-in' ? (
          <>
            <Button type="submit" size="lg" className="h-12 text-base" disabled={!code.trim()}>
              Rejoindre le groupe
            </Button>
            <Button type="button" variant="ghost" onClick={() => void signOut()}>
              Utiliser un autre compte Google ({auth.session.user.email})
            </Button>
          </>
        ) : (
          <Button
            type="submit"
            size="lg"
            variant="outline"
            className="h-12 gap-3 text-base"
            disabled={redirecting || !code.trim()}
          >
            <GoogleIcon />
            {redirecting ? 'Redirection…' : 'Continuer avec Google'}
          </Button>
        )}
      </form>
    </div>
  )
}
