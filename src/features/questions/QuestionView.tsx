import type { QueryKey } from '@tanstack/react-query'
import { useCurrentMember } from '@/features/auth/useCurrentMember'
import type { Question } from './api'
import { useCastVote, useLiveVotes, useMembers, usePairs, useVotes } from './hooks'
import { QuestionHeader } from './QuestionHeader'
import { ResultsPanel } from './ResultsPanel'
import { VotePanel } from './VotePanel'

type Props = {
  question: Question
  /** Clé TanStack Query de la question (mise à jour optimiste après le vote). */
  questionKey: QueryKey
  label: string
}

/** Une question : grille de vote tant qu'on n'a pas voté, résultats ensuite. */
export function QuestionView({ question, questionKey, label }: Props) {
  const { data: me } = useCurrentMember()
  const members = useMembers()
  const pairs = usePairs(question)
  const castVote = useCastVote(question, questionKey)
  const votes = useVotes(question, { paused: castVote.isPending })
  useLiveVotes(question, questionKey)

  const pairsReady = question.kind !== 'pair_fixed' || pairs.data
  if (!me || !members.data || !pairsReady) {
    return (
      <div className="flex flex-1 flex-col gap-6 py-4">
        <QuestionHeader question={question} label={label} />
        <div className="grid grid-cols-3 gap-2" aria-busy="true">
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} className="h-24 animate-pulse rounded-xl bg-muted" />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-1 flex-col gap-6 py-4">
      <QuestionHeader question={question} label={label} />
      {question.hasVoted ? (
        <ResultsPanel
          question={question}
          members={members.data}
          pairs={pairs.data ?? []}
          votes={castVote.isPending ? undefined : votes.data}
          currentMemberId={me.id}
        />
      ) : (
        <VotePanel
          question={question}
          members={members.data}
          pairs={pairs.data ?? []}
          currentMemberId={me.id}
          onVote={(choice) => castVote.mutate(choice)}
          pending={castVote.isPending}
          error={castVote.error}
        />
      )}
    </div>
  )
}
