import { Check, Copy } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { ADMIN_ERROR_MESSAGES } from './api'
import { adminErrorReason, useCloseInvitations, useOpenInvitations, useOverview } from './hooks'
import { ErrorMessage, LoadError, Loading, Section, StatusMessage } from './Section'
import { inviteLink } from './utils'

const DEFAULT_MAX_MEMBERS = 13

export function InvitationsSection() {
  const overview = useOverview()
  const open = useOpenInvitations()
  const close = useCloseInvitations()
  const [maxMembers, setMaxMembers] = useState(String(DEFAULT_MAX_MEMBERS))
  const [confirmClose, setConfirmClose] = useState(false)
  const [copied, setCopied] = useState(false)
  const reason = adminErrorReason(open.error) ?? adminErrorReason(close.error)

  const code = overview.data?.inviteCode ?? null

  async function copy(link: string) {
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Presse-papiers indisponible : le lien reste sélectionnable à la main.
    }
  }

  return (
    <Section id="admin-invitations" title="Invitations">
      {overview.isPending && <Loading />}
      {overview.isError && <LoadError />}

      {close.data !== undefined && !code && (
        <StatusMessage>
          Invitations fermées.{' '}
          {close.data === 0
            ? 'Aucun compte à nettoyer.'
            : `${close.data} compte${close.data > 1 ? 's' : ''} sans profil supprimé${close.data > 1 ? 's' : ''}.`}
        </StatusMessage>
      )}

      {overview.data && code && (
        <div className="flex flex-col gap-3 rounded-xl border p-3">
          <p className="text-sm">
            Les invitations sont <strong>ouvertes</strong>
            {overview.data.inviteMaxMembers !== null &&
              ` (${overview.data.memberCount}/${overview.data.inviteMaxMembers} membres)`}
            . Partage ce lien :
          </p>
          <div className="flex items-center gap-2">
            <input
              readOnly
              aria-label="Lien d'invitation"
              value={inviteLink(code)}
              onFocus={(event) => event.currentTarget.select()}
              className="min-w-0 flex-1 rounded-lg border bg-muted px-2 py-1.5 font-mono text-xs"
            />
            <Button
              variant="outline"
              size="icon"
              aria-label={copied ? 'Lien copié' : 'Copier le lien'}
              onClick={() => void copy(inviteLink(code))}
            >
              {copied ? <Check /> : <Copy />}
            </Button>
          </div>
          {confirmClose ? (
            <div className="flex flex-col gap-2">
              <p className="text-sm">
                Fermer les invitations ? Le lien ne marchera plus, et les comptes Google qui se sont
                connectés sans rejoindre le groupe seront supprimés.
              </p>
              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={() => setConfirmClose(false)}>
                  Annuler
                </Button>
                <Button
                  variant="destructive"
                  disabled={close.isPending}
                  onClick={() =>
                    close.mutate(undefined, { onSettled: () => setConfirmClose(false) })
                  }
                >
                  Oui, fermer
                </Button>
              </div>
            </div>
          ) : (
            <Button variant="outline" className="self-end" onClick={() => setConfirmClose(true)}>
              Fermer les invitations
            </Button>
          )}
        </div>
      )}

      {overview.data && !code && (
        <form
          className="flex flex-col gap-3 rounded-xl border p-3"
          onSubmit={(event) => {
            event.preventDefault()
            close.reset()
            open.mutate(maxMembers.trim() === '' ? null : Number(maxMembers))
          }}
        >
          <p className="text-sm">
            Les invitations sont <strong>fermées</strong> : seuls les membres de la liste peuvent se
            connecter.
          </p>
          <label className="flex items-center justify-between gap-3 text-sm">
            <span>Nombre maximum de membres (vide = sans limite)</span>
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={100}
              value={maxMembers}
              onChange={(event) => setMaxMembers(event.target.value)}
              className="w-20 rounded-lg border bg-background px-2 py-1.5 text-base"
            />
          </label>
          <Button type="submit" className="self-end" disabled={open.isPending}>
            Ouvrir les invitations
          </Button>
        </form>
      )}

      {reason && <ErrorMessage>{ADMIN_ERROR_MESSAGES[reason]}</ErrorMessage>}
    </Section>
  )
}
