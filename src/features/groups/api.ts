import { supabase } from '@/lib/supabase'

/** Un groupe d'amis dont je fais partie. `isActive` : celui que l'app affiche. */
export type Group = { id: string; name: string; isActive: boolean }

export type GroupError = 'group_not_found' | 'invalid_group_name' | 'not_admin' | 'generic'

export class GroupFailure extends Error {
  readonly reason: GroupError

  constructor(reason: GroupError) {
    super(reason)
    this.reason = reason
  }
}

const KNOWN: readonly GroupError[] = ['group_not_found', 'invalid_group_name', 'not_admin']

function failure(error: { message: string }): GroupFailure {
  return new GroupFailure(KNOWN.find((key) => key === error.message) ?? 'generic')
}

export const GROUP_ERROR_MESSAGES: Record<GroupError, string> = {
  group_not_found: 'Ce groupe n’existe pas ou tu n’en fais pas partie.',
  invalid_group_name: 'Le nom du groupe doit faire entre 1 et 40 caractères.',
  not_admin: 'Cette action est réservée à l’admin.',
  generic: 'Une erreur est survenue. Réessaie.',
}

export const GROUP_NAME_MAX = 40

/** Mes groupes, du plus ancien au plus récent. C'est la base qui sait lequel est actif. */
export async function fetchMyGroups(): Promise<Group[]> {
  const { data, error } = await supabase.rpc('my_groups')
  if (error) throw failure(error)
  return data.map((group) => ({ id: group.id, name: group.name, isActive: group.is_active }))
}

export async function switchGroup(groupId: string): Promise<void> {
  const { error } = await supabase.rpc('switch_group', { p_group_id: groupId })
  if (error) throw failure(error)
}

/**
 * (admin) Crée un groupe avec moi comme admin ; il devient mon groupe actif.
 * `observer` : je suis le groupe sans en faire partie (invisible, je ne vote pas, je vois tout).
 */
export async function createGroup(name: string, observer = false): Promise<string> {
  const { data, error } = await supabase.rpc('admin_create_group', {
    p_name: name.trim(),
    p_observer: observer,
  })
  if (error) throw failure(error)
  return data
}

/** (admin) Renomme mon groupe actif. */
export async function renameGroup(name: string): Promise<void> {
  const { error } = await supabase.rpc('admin_rename_group', { p_name: name.trim() })
  if (error) throw failure(error)
}
