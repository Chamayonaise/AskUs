import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { GROUP_ERROR_MESSAGES, GROUP_NAME_MAX } from '@/features/groups/api'
import {
  groupErrorReason,
  useCreateGroup,
  useMyGroups,
  useRenameGroup,
} from '@/features/groups/hooks'
import { ErrorMessage, LoadError, Loading, Section, StatusMessage } from './Section'

const inputClass =
  'min-w-0 flex-1 rounded-lg border bg-background px-2 py-1.5 text-base outline-none focus-visible:ring-3 focus-visible:ring-ring/50'

/** Groupe actif (renommage) et création d'un nouveau groupe d'amis. */
export function GroupSection() {
  const groups = useMyGroups()
  const active = groups.data?.find((group) => group.isActive)

  return (
    <Section id="admin-group" title="Groupe">
      {groups.isPending && <Loading />}
      {groups.isError && <LoadError />}
      {active && <RenameGroupForm key={active.id} currentName={active.name} />}
      <p className="text-sm text-muted-foreground">
        Tout ce qui est sur cette page concerne ce groupe uniquement (membres, invitations,
        calendrier). La banque de secours est commune : chaque groupe y tire ses questions de son
        côté.
      </p>
      <CreateGroupForm />
    </Section>
  )
}

function RenameGroupForm({ currentName }: { currentName: string }) {
  const rename = useRenameGroup()
  const [name, setName] = useState(currentName)
  const reason = groupErrorReason(rename.error)

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault()
        rename.mutate(name)
      }}
    >
      <div className="flex gap-2">
        <input
          aria-label="Nom du groupe"
          value={name}
          maxLength={GROUP_NAME_MAX}
          onChange={(event) => {
            rename.reset()
            setName(event.target.value)
          }}
          className={inputClass}
        />
        <Button
          type="submit"
          variant="outline"
          disabled={rename.isPending || name.trim() === '' || name.trim() === currentName}
        >
          Renommer
        </Button>
      </div>
      {rename.isSuccess && <StatusMessage>Groupe renommé.</StatusMessage>}
      {reason && <ErrorMessage>{GROUP_ERROR_MESSAGES[reason]}</ErrorMessage>}
    </form>
  )
}

function CreateGroupForm() {
  const create = useCreateGroup()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [observer, setObserver] = useState(false)
  const reason = groupErrorReason(create.error)

  if (!open) {
    return (
      <Button variant="outline" className="self-start" onClick={() => setOpen(true)}>
        Créer un autre groupe
      </Button>
    )
  }

  return (
    <form
      className="flex flex-col gap-2 rounded-xl border p-3"
      onSubmit={(event) => {
        event.preventDefault()
        create.mutate({ name, observer })
      }}
    >
      <p className="text-sm font-medium">Nouveau groupe d'amis</p>
      <p className="text-xs text-muted-foreground">
        Tu en seras l'admin et le seul membre au départ : ajoute ensuite des membres ou ouvre les
        invitations. Ses membres ne verront rien de tes autres groupes. Tu passeras de l'un à
        l'autre avec le menu en haut de l'écran.
      </p>
      <input
        aria-label="Nom du nouveau groupe"
        placeholder="Nom du groupe"
        value={name}
        maxLength={GROUP_NAME_MAX}
        onChange={(event) => setName(event.target.value)}
        className={inputClass}
      />
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          checked={observer}
          onChange={(event) => setObserver(event.target.checked)}
          className="mt-1"
        />
        <span>
          Je n'en fais pas partie (observateur)
          <span className="block text-xs text-muted-foreground">
            Invisible pour les membres : tu n'es ni candidat ni votant, tu ne poses pas de question,
            mais tu vois les questions et tous les votes, et tu gères le groupe.
          </span>
        </span>
      </label>
      {reason && <ErrorMessage>{GROUP_ERROR_MESSAGES[reason]}</ErrorMessage>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
          Annuler
        </Button>
        <Button type="submit" disabled={create.isPending || name.trim() === ''}>
          Créer le groupe
        </Button>
      </div>
    </form>
  )
}
