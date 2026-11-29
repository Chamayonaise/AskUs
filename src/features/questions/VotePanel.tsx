import { useState } from 'react'
import { MemberAvatar } from '@/components/MemberAvatar'
import { Button } from '@/components/ui/button'
import type { Pair } from '@/lib/results'
import { cn } from '@/lib/utils'
import { CastVoteFailure, type MemberSummary, type Question, type VoteChoice } from './api'
import { CAST_VOTE_ERROR_MESSAGES } from './vote-errors'

type Props = {
  question: Question
  members: MemberSummary[]
  pairs: Pair[]
  currentMemberId: string
  onVote: (choice: VoteChoice) => void
  pending: boolean
  error: unknown
}

export function VotePanel({
  question,
  members,
  pairs,
  currentMemberId,
  onVote,
  pending,
  error,
}: Props) {
  const [selected, setSelected] = useState<string[]>([])
  const byId = new Map(members.map((member) => [member.id, member]))
  const name = (id: string) => byId.get(id)?.display_name ?? '?'

  const max = question.kind === 'pair_free' ? 2 : 1
  const complete = selected.length === max

  function toggle(id: string) {
    setSelected((current) => {
      if (current.includes(id)) return current.filter((value) => value !== id)
      if (max === 1) return [id]
      return current.length < max ? [...current, id] : current
    })
  }

  function submit() {
    const [first, second] = selected
    if (!first) return
    if (question.kind === 'single') onVote({ kind: 'single', memberId: first })
    else if (question.kind === 'pair_free' && second)
      onVote({ kind: 'pair_free', memberIds: [first, second] })
    else if (question.kind === 'pair_fixed') onVote({ kind: 'pair_fixed', pairId: first })
  }

  const selectedPair =
    question.kind === 'pair_fixed' ? pairs.find((pair) => pair.id === selected[0]) : undefined
  const label = selectedPair
    ? `${name(selectedPair.member_a)} + ${name(selectedPair.member_b)}`
    : selected.map(name).join(' + ')

  const errorMessage =
    error instanceof CastVoteFailure
      ? CAST_VOTE_ERROR_MESSAGES[error.reason]
      : error
        ? CAST_VOTE_ERROR_MESSAGES.generic
        : null

  return (
    <section className="flex flex-1 flex-col gap-4" aria-label="Voter">
      <p className="text-sm text-muted-foreground">
        {question.kind === 'single' && 'Choisis une personne.'}
        {question.kind === 'pair_free' && `Choisis deux personnes (${selected.length}/2).`}
        {question.kind === 'pair_fixed' && 'Choisis un binôme.'}
      </p>

      {question.kind === 'pair_fixed' ? (
        <ul className="flex flex-col gap-2">
          {pairs.map((pair) => {
            const isSelected = selected[0] === pair.id
            return (
              <li key={pair.id}>
                <button
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => toggle(pair.id)}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-xl border p-3 text-left transition-colors',
                    isSelected
                      ? 'border-primary bg-primary/10 ring-2 ring-primary'
                      : 'hover:bg-muted',
                  )}
                >
                  <span className="flex -space-x-2">
                    <MemberAvatar
                      decorative
                      memberId={pair.member_a}
                      name={name(pair.member_a)}
                      avatarUrl={byId.get(pair.member_a)?.avatar_url}
                      className="ring-2 ring-background"
                    />
                    <MemberAvatar
                      decorative
                      memberId={pair.member_b}
                      name={name(pair.member_b)}
                      avatarUrl={byId.get(pair.member_b)?.avatar_url}
                      className="ring-2 ring-background"
                    />
                  </span>
                  <span className="font-medium">
                    {name(pair.member_a)} + {name(pair.member_b)}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      ) : (
        <ul className="grid grid-cols-3 gap-2">
          {members.map((member) => {
            const isSelected = selected.includes(member.id)
            return (
              <li key={member.id}>
                <button
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => toggle(member.id)}
                  className={cn(
                    'flex w-full flex-col items-center gap-1.5 rounded-xl border p-2.5 transition-colors',
                    isSelected
                      ? 'border-primary bg-primary/10 ring-2 ring-primary'
                      : 'hover:bg-muted',
                  )}
                >
                  <MemberAvatar
                    decorative
                    memberId={member.id}
                    name={member.display_name}
                    avatarUrl={member.avatar_url}
                    className="size-14 text-lg"
                  />
                  <span className="line-clamp-2 text-center text-xs leading-tight font-medium">
                    {member.display_name}
                    {member.id === currentMemberId && (
                      <span className="text-muted-foreground"> (toi)</span>
                    )}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}

      <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] -mx-4 mt-auto flex flex-col gap-2 bg-gradient-to-t from-background from-70% to-transparent px-4 pt-6 pb-2">
        {errorMessage && (
          <p
            role="alert"
            className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
          >
            {errorMessage}
          </p>
        )}
        <Button
          size="lg"
          className="h-12 text-base"
          disabled={!complete || pending}
          onClick={submit}
        >
          {pending ? 'Envoi…' : complete ? `Voter pour ${label}` : 'Voter'}
        </Button>
        <p className="text-center text-xs text-muted-foreground">
          Ton vote est définitif. Tu verras les résultats juste après.
        </p>
      </div>
    </section>
  )
}
