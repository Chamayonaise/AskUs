import { Users } from 'lucide-react'
import { GROUP_ERROR_MESSAGES } from './api'
import { groupErrorReason, useMyGroups, useSwitchGroup } from './hooks'

/**
 * Choix du groupe affiché, dans l'en-tête. N'apparaît que pour quelqu'un qui fait partie de
 * plusieurs groupes (en pratique : l'admin). La base vérifie l'appartenance (switch_group).
 */
export function GroupSwitcher() {
  const groups = useMyGroups()
  const change = useSwitchGroup()
  const reason = groupErrorReason(change.error)

  if (!groups.data || groups.data.length < 2) return null
  const active = groups.data.find((group) => group.isActive)

  return (
    <div className="flex min-w-0 flex-col">
      <label className="flex min-w-0 items-center gap-1.5 rounded-lg border px-2 py-1 text-sm [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground">
        <Users aria-hidden="true" />
        <span className="sr-only">Groupe</span>
        <select
          value={active?.id ?? ''}
          disabled={change.isPending}
          onChange={(event) => change.mutate(event.target.value)}
          className="max-w-36 min-w-0 truncate bg-transparent font-semibold outline-none"
        >
          {groups.data.map((group) => (
            <option key={group.id} value={group.id}>
              {group.name}
            </option>
          ))}
        </select>
      </label>
      {reason && (
        <p role="alert" className="text-xs text-destructive">
          {GROUP_ERROR_MESSAGES[reason]}
        </p>
      )}
    </div>
  )
}
