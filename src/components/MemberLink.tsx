import { Link } from 'react-router'
import { MemberAvatar } from '@/components/MemberAvatar'
import { cn } from '@/lib/utils'

type Props = {
  member: { id: string; display_name: string; avatar_url: string | null }
  /** Classes de l'avatar (taille, anneau…). */
  className?: string
  /** Classes du lien. */
  linkClassName?: string
}

/** Avatar cliquable qui mène au profil (et aux statistiques) du membre. */
export function MemberLink({ member, className, linkClassName }: Props) {
  return (
    <Link
      to={`/membre/${member.id}`}
      aria-label={`Profil de ${member.display_name}`}
      title={member.display_name}
      className={cn(
        'inline-flex shrink-0 rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
        linkClassName,
      )}
    >
      <MemberAvatar
        decorative
        memberId={member.id}
        name={member.display_name}
        avatarUrl={member.avatar_url}
        className={className}
      />
    </Link>
  )
}
