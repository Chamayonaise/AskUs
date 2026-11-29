import { ChevronRight, Sparkles } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Link } from 'react-router'
import { MemberAvatar } from '@/components/MemberAvatar'
import { Button } from '@/components/ui/button'
import type { Question } from '@/features/questions/api'
import { useHistory } from '@/features/questions/hooks'
import { formatQuestionDate } from '@/lib/dates'

export function HistoryPage() {
  const history = useHistory()
  const questions = history.data?.pages.flat() ?? []
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = history

  // Défilement infini : charge la suite quand le bas de la liste devient visible.
  const sentinel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const node = sentinel.current
    if (!node || !hasNextPage || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting) && !isFetchingNextPage) void fetchNextPage()
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [hasNextPage, isFetchingNextPage, fetchNextPage])

  const latestYear = questions[0]?.scheduledDate.slice(0, 4)

  return (
    <div className="flex flex-1 flex-col gap-4 py-4">
      <h1 className="text-2xl font-extrabold">Historique</h1>

      {history.isPending && (
        <ul
          className="flex flex-col gap-2"
          aria-busy="true"
          aria-label="Chargement de l'historique"
        >
          {Array.from({ length: 5 }, (_, index) => (
            <li key={index} className="h-20 animate-pulse rounded-xl bg-muted" />
          ))}
        </ul>
      )}

      {history.isError && (
        <div className="flex flex-col items-center gap-3 py-10 text-center">
          <p className="text-muted-foreground">Impossible de charger l'historique.</p>
          <Button onClick={() => void history.refetch()}>Réessayer</Button>
        </div>
      )}

      {history.isSuccess && questions.length === 0 && (
        <p className="py-10 text-center text-muted-foreground">
          Pas encore d'historique : les questions des jours passés apparaîtront ici.
        </p>
      )}

      {questions.length > 0 && (
        <ul className="flex flex-col gap-2">
          {questions.map((question) => (
            <li key={question.id}>
              <HistoryItem
                question={question}
                withYear={question.scheduledDate.slice(0, 4) !== latestYear}
              />
            </li>
          ))}
        </ul>
      )}

      <div ref={sentinel} />
      {hasNextPage && (
        <Button
          variant="outline"
          disabled={isFetchingNextPage}
          onClick={() => void fetchNextPage()}
        >
          {isFetchingNextPage ? 'Chargement…' : 'Voir les jours précédents'}
        </Button>
      )}
    </div>
  )
}

function HistoryItem({ question, withYear }: { question: Question; withYear: boolean }) {
  return (
    <Link
      to={`/q/${question.scheduledDate}`}
      className="flex items-center gap-3 rounded-xl border p-3 transition-colors hover:bg-muted"
    >
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="text-xs font-medium text-muted-foreground first-letter:uppercase">
          {formatQuestionDate(question.scheduledDate, { withYear })}
        </span>
        <span className="line-clamp-2 leading-snug font-semibold">{question.text}</span>
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          {question.isFallback || !question.authorName ? (
            <>
              <Sparkles className="size-3.5 text-primary" aria-hidden />
              {question.isFallback ? 'ChatGPT' : 'Auteur inconnu'}
            </>
          ) : (
            <>
              <MemberAvatar
                decorative
                memberId={question.authorId}
                name={question.authorName}
                avatarUrl={question.authorAvatarUrl}
                className="size-4 text-[0.5rem]"
              />
              {question.authorName}
            </>
          )}
        </span>
      </div>
      {question.hasVoted ? (
        <span className="shrink-0 text-xs text-muted-foreground">
          {question.voterCount} vote{question.voterCount > 1 ? 's' : ''}
        </span>
      ) : (
        <span className="shrink-0 rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground">
          À voter
        </span>
      )}
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
    </Link>
  )
}
