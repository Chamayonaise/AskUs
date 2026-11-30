import { Navigate } from 'react-router'
import { useCurrentMember } from '@/features/auth/useCurrentMember'
import { CalendarSection } from './CalendarSection'
import { FallbackSection } from './FallbackSection'
import { GroupSection } from './GroupSection'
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
      <GroupSection />
      <OverviewSection />
      <CalendarSection />
      <InvitationsSection />
      <MembersSection currentMemberId={member.id} />
      <FallbackSection />
    </div>
  )
}
