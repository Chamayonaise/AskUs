import { LogOut } from 'lucide-react'
import { useState } from 'react'
import { MemberAvatar } from '@/components/MemberAvatar'
import { Button } from '@/components/ui/button'
import { signOut } from '@/features/auth/auth-api'
import { useCurrentMember } from '@/features/auth/useCurrentMember'
import { PhotoPicker } from '@/features/members/PhotoPicker'
import { InstallHelp } from '@/features/push/InstallHelp'
import { NotificationsSetting } from '@/features/push/NotificationsSetting'

export function SettingsPage() {
  const { data: member } = useCurrentMember()
  const [signingOut, setSigningOut] = useState(false)

  return (
    <div className="flex flex-col gap-8 py-4">
      <h1 className="text-2xl font-extrabold">Réglages</h1>

      {member && (
        <div className="flex items-center gap-3">
          <MemberAvatar
            memberId={member.id}
            name={member.display_name}
            avatarUrl={member.avatar_url}
            className="size-12"
            decorative
          />
          <div className="flex min-w-0 flex-col">
            <span className="truncate font-semibold">{member.display_name}</span>
            <span className="truncate text-sm text-muted-foreground">{member.email}</span>
          </div>
        </div>
      )}
      {member && <PhotoPicker memberId={member.id} name={member.display_name} />}

      <section className="flex flex-col gap-3" aria-labelledby="settings-notifications">
        <h2 id="settings-notifications" className="text-lg font-bold">
          Notifications
        </h2>
        <NotificationsSetting />
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="settings-install">
        <h2 id="settings-install" className="text-lg font-bold">
          Installer l’app
        </h2>
        <InstallHelp />
      </section>

      <Button
        variant="outline"
        className="self-start"
        disabled={signingOut}
        onClick={() => {
          setSigningOut(true)
          void signOut().finally(() => setSigningOut(false))
        }}
      >
        <LogOut />
        Se déconnecter
      </Button>
    </div>
  )
}
