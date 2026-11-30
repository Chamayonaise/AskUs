import { Sparkles } from 'lucide-react'
import { Link } from 'react-router'
import { MemberAvatar } from '@/components/MemberAvatar'
import { formatQuestionDate } from '@/lib/dates'
import type { Question } from './api'

export function QuestionHeader({ question, label }: { question: Question; label: string }) {
  return (
    <header className="flex flex-col gap-3">
      <p className="text-xs font-semibold tracking-widest text-muted-foreground uppercase">
        {label} · {formatQuestionDate(question.scheduledDate)}
      </p>
      <h1 className="text-2xl leading-tight font-extrabold text-balance">{question.text}</h1>
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        {question.isFallback || !question.authorName ? (
          <>
            <span className="inline-flex size-6 items-center justify-center rounded-full bg-primary/15 text-primary">
              <Sparkles className="size-3.5" />
            </span>
            <span>{question.isFallback ? 'Question de ChatGPT' : 'Auteur inconnu'}</span>
          </>
        ) : (
          <>
            <MemberAvatar
              decorative
              memberId={question.authorId}
              name={question.authorName}
              avatarUrl={question.authorAvatarUrl}
              className="size-6 text-[0.6rem]"
            />
            <span>
              Question de{' '}
              {question.authorId ? (
                <Link
                  to={`/membre/${question.authorId}`}
                  className="font-medium text-foreground underline-offset-4 hover:underline"
                >
                  {question.authorName}
                </Link>
              ) : (
                <span className="font-medium text-foreground">{question.authorName}</span>
              )}
            </span>
          </>
        )}
      </div>
    </header>
  )
}
