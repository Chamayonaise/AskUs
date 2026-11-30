import { motion } from 'motion/react'
import { MemberLink } from '@/components/MemberLink'
import { computeResults, type Pair, type Vote } from '@/lib/results'
import { cn } from '@/lib/utils'
import type { MemberSummary, Question } from './api'

type Props = {
  question: Question
  members: MemberSummary[]
  pairs: Pair[]
  votes: Vote[] | undefined
  currentMemberId: string
}

const plural = (count: number, word: string) => `${count} ${word}${count > 1 ? 's' : ''}`

export function ResultsPanel({ question, members, pairs, votes, currentMemberId }: Props) {
  if (!votes) {
    return (
      <section
        aria-busy="true"
        className="flex flex-1 flex-col items-center justify-center gap-3 py-12"
      >
        <span className="size-10 animate-spin rounded-full border-4 border-primary/20 border-t-primary" />
        <p className="text-sm text-muted-foreground">Révélation des résultats…</p>
      </section>
    )
  }

  const byId = new Map(members.map((member) => [member.id, member]))
  const name = (id: string) => byId.get(id)?.display_name ?? 'Ancien membre'
  const label = (ids: string[]) => ids.map(name).join(' + ')

  const results = computeResults(question.kind, votes, pairs, (a, b) =>
    label(a).localeCompare(label(b), 'fr'),
  )
  const voterIds = new Set(votes.map((vote) => vote.voter_id))
  const waiting = members.filter((member) => !voterIds.has(member.id))

  return (
    <section className="flex flex-col gap-4" aria-label="Résultats">
      <div className="flex items-baseline justify-between">
        <h2 className="text-lg font-bold">Résultats</h2>
        <span className="text-sm text-muted-foreground">{plural(results.total, 'vote')}</span>
      </div>

      <ol className="flex flex-col gap-3">
        {results.entries.map((entry, index) => {
          const mine = entry.voterIds.includes(currentMemberId)
          const isTop = entry.rank === 1
          return (
            <motion.li
              key={entry.key}
              layout
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.08, type: 'spring', bounce: 0.25 }}
              className={cn('rounded-xl border p-3', isTop && 'border-primary/40 bg-primary/5')}
            >
              <div className="flex items-center gap-3">
                <span
                  className={cn(
                    'w-6 shrink-0 text-center text-sm font-bold',
                    isTop ? 'text-primary' : 'text-muted-foreground',
                  )}
                  aria-label={`${entry.rank}e${entry.tied ? ' ex aequo' : ''}`}
                >
                  {entry.rank}
                </span>
                <span className="flex shrink-0 -space-x-2">
                  {entry.memberIds.map((id) => (
                    <MemberLink
                      key={id}
                      member={{
                        id,
                        display_name: name(id),
                        avatar_url: byId.get(id)?.avatar_url ?? null,
                      }}
                      className="ring-2 ring-background"
                    />
                  ))}
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate font-semibold">{label(entry.memberIds)}</span>
                    <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
                      {Math.round(entry.share * 100)} %
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-muted">
                    <motion.div
                      className={cn('h-full rounded-full', isTop ? 'bg-primary' : 'bg-primary/50')}
                      initial={{ width: 0 }}
                      animate={{ width: `${entry.share * 100}%` }}
                      transition={{ delay: 0.15 + index * 0.08, duration: 0.6, ease: 'easeOut' }}
                    />
                  </div>
                </div>
              </div>
              <p className="mt-2 pl-9 text-xs text-muted-foreground">
                {plural(entry.count, 'vote')}
                {entry.tied && ' · ex aequo'} · {entry.voterIds.map(name).join(', ')}
                {mine && (
                  <span className="ml-1.5 rounded-full bg-primary/15 px-1.5 py-0.5 font-medium text-primary">
                    ton vote
                  </span>
                )}
              </p>
            </motion.li>
          )
        })}
      </ol>

      {waiting.length > 0 && (
        <p className="text-xs text-muted-foreground">
          <span className="font-medium">Pas encore voté :</span>{' '}
          {waiting.map((member) => member.display_name).join(', ')}
        </p>
      )}
    </section>
  )
}
