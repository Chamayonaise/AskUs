import { BellRing, X } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { Button, buttonVariants } from '@/components/ui/button'
import { pushErrorReason, useEnablePush, usePushStatus } from './hooks'
import { PUSH_ERROR_MESSAGES } from './push'

const DISMISS_KEY = 'askus.push-prompt-dismissed'

function readDismissed() {
  try {
    return localStorage.getItem(DISMISS_KEY) === '1'
  } catch {
    return false
  }
}

function saveDismissed() {
  try {
    localStorage.setItem(DISMISS_KEY, '1')
  } catch {
    // Stockage indisponible (navigation privée) : l'encart reviendra, tant pis.
  }
}

/** Encart de la page du jour : propose les notifications tant qu'elles sont inactives. */
export function PushPrompt() {
  const status = usePushStatus()
  const enable = useEnablePush()
  const [dismissed, setDismissed] = useState(readDismissed)
  const reason = pushErrorReason(enable.error)

  if (dismissed || (status.data !== 'off' && status.data !== 'ios-install')) return null

  function dismiss() {
    saveDismissed()
    setDismissed(true)
  }

  return (
    <aside
      aria-label="Notifications"
      className="mt-3 flex flex-col gap-2 rounded-xl border border-primary/30 bg-primary/10 p-3 text-sm"
    >
      <div className="flex items-start gap-2">
        <BellRing className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
        <p className="flex-1">
          {status.data === 'off'
            ? 'Reçois la question du jour chaque matin à 9 h.'
            : 'Installe Ask Us sur ton écran d’accueil pour recevoir la question chaque matin à 9 h.'}
        </p>
        <button
          type="button"
          aria-label="Masquer"
          onClick={dismiss}
          className="-m-1 rounded p-1 text-muted-foreground hover:text-foreground"
        >
          <X className="size-4" />
        </button>
      </div>
      {reason && (
        <p role="alert" className="text-destructive">
          {PUSH_ERROR_MESSAGES[reason]}
        </p>
      )}
      <div className="flex justify-end">
        {status.data === 'off' ? (
          <Button size="sm" disabled={enable.isPending} onClick={() => enable.mutate()}>
            Activer
          </Button>
        ) : (
          <Link to="/reglages" className={buttonVariants({ size: 'sm', variant: 'outline' })}>
            Comment faire
          </Link>
        )}
      </div>
    </aside>
  )
}
