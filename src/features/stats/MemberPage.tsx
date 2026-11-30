import { ChevronRight, Crosshair, Flower2, Heart, Settings, Trophy, UsersRound } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router'
import { z } from 'zod'
import { MemberAvatar } from '@/components/MemberAvatar'
import { MemberLink } from '@/components/MemberLink'
import { Button, buttonVariants } from '@/components/ui/button'
import { useCurrentMember } from '@/features/auth/useCurrentMember'
import type { MemberSummary } from '@/features/questions/api'
import { useMembers } from '@/features/questions/hooks'
import { formatQuestionDate } from '@/lib/dates'
import { MemberStatsFailure, type MemberCount, type MemberStats } from './api'
import { consensusPercent, consensusTitle, joinNames, plural, topTied } from './format'
import { useMemberStats } from './hooks'

const memberIdSchema = z.guid()

/** Nombre de victoires affichées avant « Tout voir ». */
const WINS_PREVIEW = 5

export function MemberPage() {
  const { id = '' } = useParams()
  const validId = memberIdSchema.safeParse(id).success
  return validId ? <MemberProfile memberId={id} /> : <MemberNotFound />
}

function MemberNotFound() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
      <h1 className="text-2xl font-bold">Membre introuvable</h1>
      <Link to="/" className="text-primary underline underline-offset-4">
        Retour à la question du jour
      </Link>
    </div>
  )
}

function MemberProfile({ memberId }: { memberId: string }) {
  const { data: me } = useCurrentMember()
  const members = useMembers()
  const stats = useMemberStats(memberId)

  if (members.isPending) return <Spinner />
  const member = members.data?.find((candidate) => candidate.id === memberId)
  if (
    (members.isSuccess && !member) ||
    (stats.error instanceof MemberStatsFailure && stats.error.reason === 'member_not_found')
  ) {
    return <MemberNotFound />
  }
  if (!member) return <ErrorMessage />

  const isMe = me?.id === member.id
  const others = (members.data ?? []).filter((candidate) => candidate.id !== member.id)

  return (
    <div className="flex flex-col gap-8 py-4">
      <header className="flex flex-col items-center gap-3 text-center">
        <MemberAvatar
          memberId={member.id}
          name={member.display_name}
          avatarUrl={member.avatar_url}
          className="size-28 text-4xl"
          decorative
        />
        <h1 className="text-2xl font-extrabold">{member.display_name}</h1>
        {isMe && (
          <Link to="/reglages" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
            <Settings />
            Modifier mon profil
          </Link>
        )}
      </header>

      <section className="flex flex-col gap-4" aria-labelledby="member-stats">
        <h2 id="member-stats" className="text-lg font-bold">
          Statistiques
        </h2>
        {stats.isPending ? (
          <Spinner />
        ) : stats.isError ? (
          <ErrorMessage />
        ) : (
          <StatsContent
            stats={stats.data}
            member={member}
            isMe={isMe}
            members={members.data ?? []}
          />
        )}
      </section>

      {others.length > 0 && (
        <nav aria-label="Autres membres" className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold text-muted-foreground">Voir un autre membre</h2>
          <ul className="flex flex-wrap gap-2">
            {others.map((other) => (
              <li key={other.id}>
                <MemberLink member={other} className="size-10" />
              </li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  )
}

function StatsContent({
  stats,
  member,
  isMe,
  members,
}: {
  stats: MemberStats
  member: MemberSummary
  isMe: boolean
  members: MemberSummary[]
}) {
  if (stats.questions === 0) {
    return (
      <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
        Les statistiques se débloquent quand tu votes : elles ne portent que sur les questions dont
        tu as déjà vu les résultats.
      </p>
    )
  }

  const byId = new Map(members.map((candidate) => [candidate.id, candidate]))
  const percent = consensusPercent(stats.consensus)
  const title = consensusTitle(stats.consensus)
  const who = isMe ? 'toi' : member.display_name

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3">
        <StatCard icon={<Trophy />} title="Victoires">
          <BigNumber>{stats.wins.length}</BigNumber>
          <Caption>
            {stats.wins.length > 1 ? 'questions remportées' : 'question remportée'}, en solo ou en
            binôme
          </Caption>
        </StatCard>

        <StatCard icon={<Flower2 />} title="Narcissisme">
          <BigNumber>{stats.self_votes}</BigNumber>
          <Caption>
            {stats.self_votes > 1 ? 'votes' : 'vote'} pour soi sur {stats.votes_cast}
          </Caption>
        </StatCard>

        <PeopleCard
          icon={<Heart />}
          title="Fan n°1"
          entries={topTied(stats.fans)}
          byId={byId}
          empty={`Personne n’a encore voté pour ${who}`}
          caption={(votes, tied) =>
            `${plural(votes, 'vote')} pour ${who}${tied ? ', à égalité' : ''}`
          }
        />

        <PeopleCard
          icon={<Crosshair />}
          title="Cible préférée"
          entries={topTied(stats.favorite_targets)}
          byId={byId}
          empty={
            isMe
              ? 'Tu n’as encore voté pour personne'
              : `${member.display_name} n’a encore voté pour personne`
          }
          caption={(votes, tied) =>
            `${plural(votes, 'vote')} de ${isMe ? 'ta part' : member.display_name}${tied ? ', à égalité' : ''}`
          }
        />
      </div>

      <StatCard icon={<UsersRound />} title="Dans le consensus">
        {percent === null ? (
          <Caption>Pas encore de vote à comparer avec le groupe.</Caption>
        ) : (
          <>
            <div className="flex items-baseline justify-between gap-2">
              <BigNumber>{percent} %</BigNumber>
              {title && (
                <span className="rounded-full bg-primary/15 px-2 py-0.5 text-xs font-semibold text-primary">
                  {title}
                </span>
              )}
            </div>
            <div
              className="h-2 overflow-hidden rounded-full bg-muted"
              role="meter"
              aria-label="Votes pour le gagnant"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
            >
              <div className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
            </div>
            <Caption>
              {stats.consensus.agreed} {stats.consensus.agreed > 1 ? 'votes' : 'vote'} sur{' '}
              {stats.consensus.counted} pour le choix arrivé en tête
            </Caption>
          </>
        )}
      </StatCard>

      {stats.wins.length > 0 && <WinsList wins={stats.wins} />}

      <p className="text-xs text-muted-foreground">
        Calculé sur {plural(stats.questions, 'question')} où tu as voté : les résultats que tu n’as
        pas encore vus restent secrets.
      </p>
    </div>
  )
}

function WinsList({ wins }: { wins: MemberStats['wins'] }) {
  const [showAll, setShowAll] = useState(false)
  const visible = showAll ? wins : wins.slice(0, WINS_PREVIEW)
  return (
    <section className="flex flex-col gap-2" aria-labelledby="member-wins">
      <h3 id="member-wins" className="text-sm font-semibold text-muted-foreground">
        Questions remportées
      </h3>
      <ul className="flex flex-col gap-2">
        {visible.map((win) => (
          <li key={win.question_id}>
            <Link
              to={`/q/${win.scheduled_date}`}
              className="flex items-center gap-3 rounded-xl border p-3 transition-colors hover:bg-muted"
            >
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="text-xs font-medium text-muted-foreground first-letter:uppercase">
                  {formatQuestionDate(win.scheduled_date)}
                </span>
                <span className="line-clamp-2 leading-snug font-semibold">{win.text}</span>
              </div>
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                {win.votes}/{win.total}
              </span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
      {wins.length > WINS_PREVIEW && (
        <Button
          variant="ghost"
          size="sm"
          className="self-start"
          onClick={() => setShowAll(!showAll)}
        >
          {showAll ? 'Voir moins' : `Tout voir (${wins.length})`}
        </Button>
      )}
    </section>
  )
}

function PeopleCard({
  icon,
  title,
  entries,
  byId,
  empty,
  caption,
}: {
  icon: ReactNode
  title: string
  entries: MemberCount[]
  byId: Map<string, MemberSummary>
  empty: string
  caption: (votes: number, tied: boolean) => string
}) {
  const people = entries.map(
    (entry) =>
      byId.get(entry.member_id) ?? {
        id: entry.member_id,
        display_name: 'Ancien membre',
        avatar_url: null,
      },
  )
  const first = entries[0]
  return (
    <StatCard icon={icon} title={title}>
      {first ? (
        <>
          <span className="flex -space-x-2">
            {people.map((person) => (
              <MemberLink key={person.id} member={person} className="ring-2 ring-card" />
            ))}
          </span>
          <span className="leading-snug font-semibold">
            {joinNames(people.map((person) => person.display_name))}
          </span>
          <Caption>{caption(first.votes, entries.length > 1)}</Caption>
        </>
      ) : (
        <Caption>{empty}</Caption>
      )}
    </StatCard>
  )
}

function StatCard({
  icon,
  title,
  children,
}: {
  icon: ReactNode
  title: string
  children: ReactNode
}) {
  return (
    <article className="flex flex-col gap-2 rounded-xl border bg-card p-3">
      <h3 className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase [&_svg]:size-3.5 [&_svg]:text-primary">
        {icon}
        {title}
      </h3>
      {children}
    </article>
  )
}

function BigNumber({ children }: { children: ReactNode }) {
  return <span className="text-3xl leading-none font-extrabold tabular-nums">{children}</span>
}

function Caption({ children }: { children: ReactNode }) {
  return <p className="text-xs text-muted-foreground">{children}</p>
}

function Spinner() {
  return (
    <div aria-busy="true" className="flex justify-center py-8">
      <span className="size-8 animate-spin rounded-full border-4 border-primary/20 border-t-primary" />
    </div>
  )
}

function ErrorMessage() {
  return (
    <p role="alert" className="text-sm text-destructive">
      Impossible de charger les statistiques. Vérifie ta connexion et réessaie.
    </p>
  )
}
