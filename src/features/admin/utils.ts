import { INVITE_PARAM } from '@/features/auth/invite'

/** Lien d'invitation à partager, sur le domaine courant. */
export function inviteLink(code: string, origin = window.location.origin) {
  return `${origin}/rejoindre?${INVITE_PARAM}=${code}`
}

/** Une question par ligne, espaces de bord retirés, lignes vides ignorées. */
export function parseLines(input: string): string[] {
  return input
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
}
