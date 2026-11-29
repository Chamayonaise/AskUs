import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { signOut } from './auth-api'

export function NotInvitedPage({ email }: { email: string | undefined }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
      <h1 className="text-2xl font-bold">Accès réservé</h1>
      <p className="text-muted-foreground">
        Le compte <strong className="text-foreground">{email ?? 'utilisé'}</strong> ne fait pas
        partie du groupe. Demande à l'admin de t'ajouter, ou connecte-toi avec un autre compte
        Google.
      </p>
      <Button size="lg" onClick={() => void signOut()}>
        Changer de compte
      </Button>
      <Link to="/rejoindre" className="text-sm text-primary underline underline-offset-4">
        J'ai un code d'invitation
      </Link>
    </div>
  )
}
