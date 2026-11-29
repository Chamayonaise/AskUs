import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { supabase } from '@/lib/supabase'

// Comptes créés par supabase/seed.sql (mot de passe commun). Dev local uniquement :
// ce module n'est chargé que si import.meta.env.DEV.
const DEV_PASSWORD = 'askus-dev'
const DEV_ACCOUNTS = [
  { name: 'Alice (admin)', email: 'alice@askus.local' },
  { name: 'Bastien', email: 'bastien@askus.local' },
  { name: 'Chloé', email: 'chloe@askus.local' },
  { name: 'Driss', email: 'driss@askus.local' },
  { name: 'Emma', email: 'emma@askus.local' },
]

export default function DevLogin() {
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState<string | null>(null)

  async function login(email: string) {
    setError(null)
    setPending(email)
    const result = await supabase.auth.signInWithPassword({ email, password: DEV_PASSWORD })
    setPending(null)
    if (result.error) {
      setError(`${result.error.message} (la stack locale et le seed sont-ils à jour ?)`)
    }
  }

  return (
    <section className="rounded-xl border border-dashed p-4">
      <h2 className="mb-1 text-sm font-semibold">Dev local</h2>
      <p className="mb-3 text-xs text-muted-foreground">Comptes du seed, sans passer par Google.</p>
      <div className="flex flex-wrap gap-2">
        {DEV_ACCOUNTS.map((account) => (
          <Button
            key={account.email}
            size="sm"
            variant="secondary"
            disabled={pending !== null}
            onClick={() => void login(account.email)}
          >
            {pending === account.email ? '…' : account.name}
          </Button>
        ))}
      </div>
      {error && <p className="mt-2 text-xs text-destructive">{error}</p>}
    </section>
  )
}
