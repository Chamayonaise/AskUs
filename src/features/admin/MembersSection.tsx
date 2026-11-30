import { useState } from 'react'
import { MemberAvatar } from '@/components/MemberAvatar'
import { Button } from '@/components/ui/button'
import { PhotoPicker } from '@/features/members/PhotoPicker'
import { ADMIN_ERROR_MESSAGES, type AdminMember } from './api'
import {
  adminErrorReason,
  useAddMember,
  useAdminMembers,
  useDeleteMember,
  useRenameMember,
} from './hooks'
import { ErrorMessage, LoadError, Loading, Section } from './Section'

const NAME_MAX = 40

const inputClass =
  'min-w-0 rounded-lg border bg-background px-2 py-1.5 text-base outline-none focus-visible:ring-3 focus-visible:ring-ring/50'

export function MembersSection({ currentMemberId }: { currentMemberId: string }) {
  const members = useAdminMembers()

  return (
    <Section id="admin-members" title="Membres">
      {members.isPending && <Loading />}
      {members.isError && <LoadError />}
      {members.data && (
        <ul className="flex flex-col divide-y rounded-xl border">
          {members.data.map((member) => (
            <li key={member.id}>
              <MemberRow member={member} isSelf={member.id === currentMemberId} />
            </li>
          ))}
        </ul>
      )}
      <AddMemberForm />
    </Section>
  )
}

function MemberRow({ member, isSelf }: { member: AdminMember; isSelf: boolean }) {
  const [mode, setMode] = useState<'view' | 'rename' | 'delete'>('view')
  const [name, setName] = useState(member.display_name)
  const rename = useRenameMember()
  const remove = useDeleteMember()
  const reason = adminErrorReason(rename.error) ?? adminErrorReason(remove.error)

  return (
    <article className="flex flex-col gap-2 p-3" aria-label={member.display_name}>
      <div className="flex items-center gap-3">
        <MemberAvatar
          memberId={member.id}
          name={member.display_name}
          avatarUrl={member.avatar_url}
          decorative
        />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate font-semibold">
            {member.display_name}
            {member.is_admin && (
              <span className="ml-2 rounded bg-primary/10 px-1.5 py-0.5 text-xs font-medium text-primary">
                {member.is_observer ? 'observateur · invisible pour le groupe' : 'admin'}
              </span>
            )}
          </span>
          <span className="truncate text-xs text-muted-foreground">
            {member.email === null
              ? 'en attente : il choisira ce profil en rejoignant par le lien'
              : `${member.email} · ${member.user_id ? 'connecté' : 'jamais connecté'}`}
          </span>
        </div>
      </div>

      {mode === 'rename' && (
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            rename.mutate(
              { id: member.id, displayName: name },
              { onSuccess: () => setMode('view') },
            )
          }}
        >
          <input
            aria-label={`Nouveau nom de ${member.display_name}`}
            value={name}
            maxLength={NAME_MAX}
            onChange={(event) => setName(event.target.value)}
            className={`${inputClass} flex-1`}
          />
          <Button type="button" variant="ghost" onClick={() => setMode('view')}>
            Annuler
          </Button>
          <Button type="submit" disabled={rename.isPending || name.trim() === ''}>
            OK
          </Button>
        </form>
      )}

      {mode === 'delete' && (
        <div className="flex items-center justify-end gap-2">
          <span className="text-sm">Retirer {member.display_name} du groupe ?</span>
          <Button variant="ghost" onClick={() => setMode('view')}>
            Non
          </Button>
          <Button
            variant="destructive"
            disabled={remove.isPending}
            onClick={() => remove.mutate(member.id, { onError: () => setMode('view') })}
          >
            Oui, retirer
          </Button>
        </div>
      )}

      {mode === 'view' && (
        <div className="flex justify-end gap-2">
          {!isSelf && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                remove.reset()
                setMode('delete')
              }}
            >
              Retirer
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              rename.reset()
              setName(member.display_name)
              setMode('rename')
            }}
          >
            Renommer
          </Button>
        </div>
      )}

      {mode === 'view' && <PhotoPicker memberId={member.id} name={member.display_name} />}

      {reason && <ErrorMessage>{ADMIN_ERROR_MESSAGES[reason]}</ErrorMessage>}
    </article>
  )
}

function AddMemberForm() {
  const add = useAddMember()
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const reason = adminErrorReason(add.error)

  return (
    <form
      className="flex flex-col gap-2 rounded-xl border p-3"
      onSubmit={(event) => {
        event.preventDefault()
        add.mutate(
          { email, displayName: name },
          {
            onSuccess: () => {
              setEmail('')
              setName('')
            },
          },
        )
      }}
    >
      <p className="text-sm font-medium">Ajouter un membre</p>
      <input
        aria-label="Nom affiché"
        placeholder="Prénom"
        maxLength={NAME_MAX}
        value={name}
        onChange={(event) => setName(event.target.value)}
        className={inputClass}
      />
      <input
        type="email"
        aria-label="Adresse Gmail (facultative)"
        placeholder="Adresse Gmail (facultative)"
        autoComplete="off"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        className={inputClass}
      />
      <p className="text-xs text-muted-foreground">
        Sans adresse, le profil est « en attente » : la personne le choisira en ouvrant le lien
        d'invitation. Avec son adresse Gmail, elle peut se connecter directement.
      </p>
      {reason && <ErrorMessage>{ADMIN_ERROR_MESSAGES[reason]}</ErrorMessage>}
      <Button type="submit" className="self-end" disabled={add.isPending || name.trim() === ''}>
        Ajouter le membre
      </Button>
    </form>
  )
}
