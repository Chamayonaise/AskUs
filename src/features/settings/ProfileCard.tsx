import { Camera, ChartColumn } from 'lucide-react'
import { Link } from 'react-router'
import { MemberAvatar } from '@/components/MemberAvatar'
import { Button, buttonVariants } from '@/components/ui/button'
import type { Member } from '@/features/auth/useCurrentMember'
import { usePhotoEditor } from '@/features/members/usePhotoEditor'

/** Mon profil : photo (cliquable pour la changer), nom, email. */
export function ProfileCard({ member }: { member: Member }) {
  const editor = usePhotoEditor(member.id, member.display_name)

  return (
    <section className="flex flex-col gap-3" aria-label="Mon profil">
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={editor.open}
          disabled={editor.uploading}
          aria-label="Changer ma photo de profil"
          className="relative shrink-0 rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60"
        >
          <MemberAvatar
            memberId={member.id}
            name={member.display_name}
            avatarUrl={member.avatar_url}
            className="size-20 text-2xl"
            decorative
          />
          <span
            aria-hidden
            className="absolute right-0 bottom-0 flex size-7 items-center justify-center rounded-full border-2 border-background bg-primary text-primary-foreground"
          >
            <Camera className="size-3.5" />
          </span>
        </button>
        <div className="flex min-w-0 flex-col">
          <span className="truncate text-lg font-semibold">{member.display_name}</span>
          <span className="truncate text-sm text-muted-foreground">{member.email}</span>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Link
          to={`/membre/${member.id}`}
          className={buttonVariants({ variant: 'outline', size: 'sm' })}
        >
          <ChartColumn />
          Mes statistiques
        </Link>
        <Button variant="outline" size="sm" disabled={editor.uploading} onClick={editor.open}>
          <Camera />
          {editor.uploading
            ? 'Envoi…'
            : editor.hasPhoto
              ? 'Changer ma photo'
              : 'Ajouter une photo de profil'}
        </Button>
        {editor.hasPhoto && (
          <Button variant="ghost" size="sm" disabled={editor.removing} onClick={editor.remove}>
            Retirer ma photo
          </Button>
        )}
      </div>
      {editor.input}
      {editor.error}
    </section>
  )
}
