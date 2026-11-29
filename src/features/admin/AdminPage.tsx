import { Navigate } from 'react-router'
import { useCurrentMember } from '@/features/auth/useCurrentMember'
import { FallbackSection } from './FallbackSection'
import { InvitationsSection } from './InvitationsSection'
import { MembersSection } from './MembersSection'
import { OverviewSection } from './OverviewSection'

/** Administration (admin uniquement). La vraie protection est côté base : `not_admin`. */
export function AdminPage() {
  const { data: member } = useCurrentMember()
  if (!member?.is_admin) return <Navigate to="/" replace />

  return (
    <div className="flex flex-col gap-8 py-4">
      <h1 className="text-2xl font-extrabold">Administration</h1>
      <OverviewSection />
      <InvitationsSection />
      <MembersSection currentMemberId={member.id} />
      <FallbackSection />
    </div>
  )
}

// Chargé à la demande par le routeur (seul l'admin y va).
export { AdminPage as Component }
