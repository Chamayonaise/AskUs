import { CheckCircle2, Share, SquarePlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { promptInstall, useCanPromptInstall } from './install-prompt'
import { currentPlatform } from './platform'

/** Comment installer l'app sur l'écran d'accueil, selon l'appareil. */
export function InstallHelp() {
  const canPrompt = useCanPromptInstall()
  const platform = currentPlatform()

  if (platform.standalone) {
    return (
      <p className="flex items-center gap-2 rounded-xl border p-3 text-sm">
        <CheckCircle2 className="size-4 shrink-0 text-primary" aria-hidden />
        L’app est installée sur cet appareil.
      </p>
    )
  }

  return (
    <div className="flex flex-col gap-3 rounded-xl border p-3 text-sm">
      {canPrompt ? (
        <>
          <p>Ajoute Ask Us à ton écran d’accueil pour l’ouvrir comme une vraie app.</p>
          <Button className="self-end" onClick={() => void promptInstall()}>
            Installer l’app
          </Button>
        </>
      ) : platform.ios ? (
        <ol className="flex list-decimal flex-col gap-2 pl-5">
          <li>Ouvre ce site dans Safari.</li>
          <li>
            Touche le bouton Partager{' '}
            <Share
              className="inline size-4 align-text-bottom"
              aria-label="(carré avec une flèche)"
            />{' '}
            en bas de l’écran.
          </li>
          <li>
            Choisis « Sur l’écran d’accueil »{' '}
            <SquarePlus className="inline size-4 align-text-bottom" aria-hidden />, puis « Ajouter
            ».
          </li>
          <li>Ouvre Ask Us depuis la nouvelle icône.</li>
        </ol>
      ) : (
        <p>
          Dans le menu du navigateur (⋮), choisis « Installer l’application » ou « Ajouter à l’écran
          d’accueil ».
        </p>
      )}
    </div>
  )
}
