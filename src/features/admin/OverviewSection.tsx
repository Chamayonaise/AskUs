import { AlertTriangle } from 'lucide-react'
import type { ReactNode } from 'react'
import { formatQuestionDate } from '@/lib/dates'
import { cn } from '@/lib/utils'
import { useOverview } from './hooks'
import { LoadError, Loading, Section } from './Section'

/** En dessous, la banque de secours est signalée comme presque vide (ARCHITECTURE.md §12). */
export const LOW_FALLBACK_THRESHOLD = 7

const tickTime = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Europe/Paris',
  day: 'numeric',
  month: 'long',
  hour: '2-digit',
  minute: '2-digit',
})

export function OverviewSection() {
  const overview = useOverview()

  return (
    <Section id="admin-overview" title="État">
      {overview.isPending && <Loading />}
      {overview.isError && <LoadError />}
      {overview.data && (
        <dl className="grid grid-cols-2 gap-2">
          <Stat label="Membres">
            {overview.data.memberCount}
            <Detail>{overview.data.linkedCount} déjà connectés</Detail>
          </Stat>
          <Stat label="Questions programmées">
            {overview.data.upcomingCount}
            <Detail>
              {overview.data.nextFreeDay
                ? `Premier jour sans question : ${formatQuestionDate(overview.data.nextFreeDay)}`
                : 'Toute l’année est programmée'}
            </Detail>
          </Stat>
          <Stat
            label="Banque de secours"
            warning={overview.data.fallbackRemaining < LOW_FALLBACK_THRESHOLD}
          >
            {overview.data.fallbackRemaining}
            <Detail>
              {overview.data.fallbackRemaining < LOW_FALLBACK_THRESHOLD
                ? 'Presque vide : ajoute des questions'
                : `restantes, ${overview.data.fallbackUsed} déjà utilisées`}
            </Detail>
          </Stat>
          <Stat
            label="Tâche automatique"
            warning={
              overview.data.lastTickStatus !== null && overview.data.lastTickStatus !== 'succeeded'
            }
          >
            <span className="text-base">
              {overview.data.lastTickStatus === null
                ? 'Pas encore lancée'
                : overview.data.lastTickStatus === 'succeeded'
                  ? 'OK'
                  : 'En échec'}
            </span>
            <Detail>
              {overview.data.lastTickAt
                ? `Dernier passage : ${tickTime.format(new Date(overview.data.lastTickAt))}`
                : 'Elle tourne au début de chaque heure'}
            </Detail>
          </Stat>
        </dl>
      )}
    </Section>
  )
}

function Stat({
  label,
  warning = false,
  children,
}: {
  label: string
  warning?: boolean
  children: ReactNode
}) {
  return (
    <div
      className={cn(
        'flex flex-col gap-1 rounded-xl border p-3',
        warning && 'border-destructive/40 bg-destructive/5',
      )}
    >
      <dt className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
        {warning && <AlertTriangle className="size-3.5 text-destructive" aria-label="Attention" />}
        {label}
      </dt>
      <dd className="flex flex-col gap-0.5 text-2xl font-extrabold tabular-nums">{children}</dd>
    </div>
  )
}

function Detail({ children }: { children: ReactNode }) {
  return <span className="text-xs font-normal text-muted-foreground">{children}</span>
}
