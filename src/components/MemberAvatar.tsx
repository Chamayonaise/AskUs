import { useMemberPhoto } from '@/features/members/photos'
import { cn } from '@/lib/utils'

type Props = {
  /** Pour afficher la photo du membre si l'admin (ou lui) en a mis une. */
  memberId?: string | null
  name: string
  avatarUrl?: string | null
  className?: string
  /** Le nom est déjà écrit à côté : l'avatar est masqué aux lecteurs d'écran. */
  decorative?: boolean
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')
}

export function MemberAvatar({ memberId, name, avatarUrl, className, decorative = false }: Props) {
  const photo = useMemberPhoto(memberId)
  const src = photo ?? avatarUrl
  return (
    <span
      aria-hidden={decorative || undefined}
      className={cn(
        'inline-flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary/15 text-sm font-semibold text-primary',
        className,
      )}
    >
      {src ? (
        <img src={src} alt={name} className="size-full object-cover" referrerPolicy="no-referrer" />
      ) : (
        <span aria-label={name}>{initials(name)}</span>
      )}
    </span>
  )
}
