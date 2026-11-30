import { useQueryClient } from '@tanstack/react-query'
import { ShieldCheck } from 'lucide-react'
import { useEffect } from 'react'
import { Link, Outlet } from 'react-router'
import { BottomNav } from '@/components/BottomNav'
import { MemberAvatar } from '@/components/MemberAvatar'
import { useCurrentMember } from '@/features/auth/useCurrentMember'
import { GroupSwitcher } from '@/features/groups/GroupSwitcher'
import { pushKeys } from '@/features/push/hooks'
import { syncPushSubscription } from '@/features/push/push'

export function AppLayout() {
  const { data: member } = useCurrentMember()
  const memberId = member?.id

  const queryClient = useQueryClient()

  // Première visite : le service worker s'installe après le premier rendu ; une fois prêt,
  // les notifications deviennent disponibles.
  useEffect(() => {
    void navigator.serviceWorker?.ready.then(() =>
      queryClient.invalidateQueries({ queryKey: pushKeys.status }),
    )
  }, [queryClient])

  // Réenregistre l'abonnement push de l'appareil pour le membre connecté.
  useEffect(() => {
    if (memberId) void syncPushSubscription()
  }, [memberId])

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[calc(4rem+env(safe-area-inset-bottom))]">
      <header className="flex items-center justify-between gap-2 py-2">
        <Link to="/" className="shrink-0 text-lg font-extrabold tracking-tight text-primary">
          Ask Us
        </Link>
        {member && (
          <div className="flex min-w-0 items-center gap-2">
            <GroupSwitcher />
            {member.is_admin && (
              <Link
                to="/admin"
                aria-label="Administration"
                title="Administration"
                className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground [&_svg]:size-4"
              >
                <ShieldCheck />
              </Link>
            )}
            <Link to="/reglages" aria-label="Réglages" title="Réglages" className="rounded-full">
              <MemberAvatar
                memberId={member.id}
                name={member.display_name}
                avatarUrl={member.avatar_url}
              />
            </Link>
          </div>
        )}
      </header>
      <main className="flex flex-1 flex-col">
        <Outlet />
      </main>
      <BottomNav />
    </div>
  )
}
