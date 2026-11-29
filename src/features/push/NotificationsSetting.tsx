import { BellOff, BellRing } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { pushErrorReason, useDisablePush, useEnablePush, usePushStatus } from './hooks'
import { PUSH_ERROR_MESSAGES } from './push'

/** Réglage des notifications pour cet appareil (page Réglages). */
export function NotificationsSetting() {
  const status = usePushStatus()
  const enable = useEnablePush()
  const disable = useDisablePush()
  const reason = pushErrorReason(enable.error) ?? pushErrorReason(disable.error)

  if (status.isPending) return <div className="h-16 animate-pulse rounded-xl bg-muted" />

  return (
    <div className="flex flex-col gap-3 rounded-xl border p-3">
      {status.data === 'on' ? (
        <>
          <p className="flex items-center gap-2 text-sm">
            <BellRing className="size-4 shrink-0 text-primary" aria-hidden />
            Activées sur cet appareil : la question arrive chaque jour à 9 h.
          </p>
          <Button
            variant="outline"
            className="self-end"
            disabled={disable.isPending}
            onClick={() => disable.mutate()}
          >
            Désactiver
          </Button>
        </>
      ) : status.data === 'off' ? (
        <>
          <p className="text-sm">Reçois la question du jour chaque matin à 9 h.</p>
          <Button className="self-end" disabled={enable.isPending} onClick={() => enable.mutate()}>
            {enable.isPending ? 'Activation…' : 'Activer les notifications'}
          </Button>
        </>
      ) : (
        <p className="flex items-start gap-2 text-sm text-muted-foreground">
          <BellOff className="mt-0.5 size-4 shrink-0" aria-hidden />
          {status.data === 'ios-install'
            ? 'Sur iPhone, les notifications ne marchent qu’avec l’app installée : ajoute Ask Us à ton écran d’accueil (voir ci-dessous), puis ouvre-la depuis l’icône.'
            : status.data === 'denied'
              ? 'Notifications bloquées pour ce site. Autorise-les dans les réglages du navigateur, puis reviens ici.'
              : 'Ce navigateur ne permet pas de recevoir les notifications.'}
        </p>
      )}
      {reason && (
        <p role="alert" className="text-sm text-destructive">
          {PUSH_ERROR_MESSAGES[reason]}
        </p>
      )}
    </div>
  )
}
