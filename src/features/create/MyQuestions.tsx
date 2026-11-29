import { useState } from 'react'
import { Button } from '@/components/ui/button'
import type { MemberSummary } from '@/features/questions/api'
import { formatQuestionDate } from '@/lib/dates'
import { CREATE_ERROR_MESSAGES, type UpcomingQuestion } from './api'
import { errorReason, useDeleteQuestion, useMyUpcoming, useUpdateQuestionText } from './hooks'
import { TEXT_MAX, TEXT_MIN } from './schema'

const KIND_LABELS = {
  single: 'Une personne',
  pair_free: 'Binôme libre',
  pair_fixed: 'Binômes imposés',
}

export function MyQuestions({ members }: { members: MemberSummary[] }) {
  const upcoming = useMyUpcoming()
  const names = new Map(members.map((member) => [member.id, member.display_name]))

  return (
    <section className="flex flex-col gap-3" aria-labelledby="my-questions-title">
      <h2 id="my-questions-title" className="text-lg font-bold">
        Mes questions programmées
      </h2>
      {upcoming.isPending && <div className="h-20 animate-pulse rounded-xl bg-muted" />}
      {upcoming.isError && (
        <p className="text-sm text-muted-foreground">Impossible de charger tes questions.</p>
      )}
      {upcoming.data?.length === 0 && (
        <p className="text-sm text-muted-foreground">
          Aucune pour l'instant. Personne d'autre ne les voit avant le jour J.
        </p>
      )}
      {upcoming.data && upcoming.data.length > 0 && (
        <ul className="flex flex-col gap-2">
          {upcoming.data.map((question) => (
            <li key={question.id}>
              <MyQuestion question={question} names={names} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function MyQuestion({
  question,
  names,
}: {
  question: UpcomingQuestion
  names: Map<string, string>
}) {
  const [editing, setEditing] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [draft, setDraft] = useState(question.text)
  const update = useUpdateQuestionText()
  const remove = useDeleteQuestion()
  const reason = errorReason(update.error) ?? errorReason(remove.error)
  const draftLength = draft.trim().length

  return (
    <article
      className="flex flex-col gap-2 rounded-xl border p-3"
      aria-label={`Question du ${formatQuestionDate(question.scheduled_date)}`}
    >
      <div className="flex items-baseline justify-between gap-2 text-xs text-muted-foreground">
        <span className="font-medium first-letter:uppercase">
          {formatQuestionDate(question.scheduled_date)}
        </span>
        <span>{KIND_LABELS[question.kind]}</span>
      </div>

      {editing ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            update.mutate(
              { id: question.id, text: draft.trim() },
              { onSuccess: () => setEditing(false) },
            )
          }}
        >
          <textarea
            aria-label="Texte de la question"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            rows={3}
            maxLength={TEXT_MAX}
            className="rounded-lg border bg-background p-2 text-base outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setEditing(false)
                setDraft(question.text)
              }}
            >
              Annuler
            </Button>
            <Button type="submit" disabled={update.isPending || draftLength < TEXT_MIN}>
              {update.isPending ? 'Enregistrement…' : 'Enregistrer'}
            </Button>
          </div>
        </form>
      ) : (
        <p className="font-semibold">{question.text}</p>
      )}

      {question.kind === 'pair_fixed' && (
        <p className="text-xs text-muted-foreground">
          {question.question_pairs
            .map(
              (pair) => `${names.get(pair.member_a) ?? '?'} + ${names.get(pair.member_b) ?? '?'}`,
            )
            .join(' · ')}
        </p>
      )}

      {reason && (
        <p role="alert" className="text-sm text-destructive">
          {CREATE_ERROR_MESSAGES[reason]}
        </p>
      )}

      {!editing && (
        <div className="flex justify-end gap-2">
          {confirmDelete ? (
            <>
              <span className="self-center text-sm">Supprimer cette question ?</span>
              <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
                Non
              </Button>
              <Button
                variant="destructive"
                disabled={remove.isPending}
                onClick={() => remove.mutate(question.id)}
              >
                Oui, supprimer
              </Button>
            </>
          ) : (
            <>
              <Button variant="ghost" onClick={() => setConfirmDelete(true)}>
                Supprimer
              </Button>
              <Button variant="outline" onClick={() => setEditing(true)}>
                Modifier le texte
              </Button>
            </>
          )}
        </div>
      )}
    </article>
  )
}
