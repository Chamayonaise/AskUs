import { LogOut, ShieldCheck } from 'lucide-react'
import { Link, Outlet } from 'react-router'
import { BottomNav } from '@/components/BottomNav'
import { MemberAvatar } from '@/components/MemberAvatar'
import { Button } from '@/components/ui/button'
import { signOut } from '@/features/auth/auth-api'
import { useCurrentMember } from '@/features/auth/useCurrentMember'

export function AppLayout() {
  const { data: member } = useCurrentMember()

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[calc(4rem+env(safe-area-inset-bottom))]">
      <header className="flex items-center justify-between py-2">
        <Link to="/" className="text-lg font-extrabold tracking-tight text-primary">
          Ask Us
        </Link>
        {member && (
          <div className="flex items-center gap-2">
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
            <MemberAvatar name={member.display_name} avatarUrl={member.avatar_url} />
            <Button
              variant="ghost"
              size="icon"
              aria-label="Se déconnecter"
              title="Se déconnecter"
              onClick={() => void signOut()}
            >
              <LogOut />
            </Button>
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
