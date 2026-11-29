import { cn } from '@/lib/utils'

type Props = {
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

export function MemberAvatar({ name, avatarUrl, className, decorative = false }: Props) {
  return (
    <span
      aria-hidden={decorative || undefined}
      className={cn(
        'inline-flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary/15 text-sm font-semibold text-primary',
        className,
      )}
    >
      {avatarUrl ? (
        <img
          src={avatarUrl}
          alt={name}
          className="size-full object-cover"
          referrerPolicy="no-referrer"
        />
      ) : (
        <span aria-label={name}>{initials(name)}</span>
      )}
    </span>
  )
}
