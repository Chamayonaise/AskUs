import { Shuffle } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { TEXT_MAX, TEXT_MIN } from '@/features/create/schema'
import { formatQuestionDate } from '@/lib/dates'
import { cn } from '@/lib/utils'
import { ADMIN_ERROR_MESSAGES, type CalendarDay } from './api'
import {
  adminErrorReason,
  useCalendar,
  useRerollFallback,
  useUpdateFallback,
  useUpdateQuestionText,
} from './hooks'
import { ErrorMessage, LoadError, Loading, Section } from './Section'

/** Jours affichés avant « Voir les 30 jours ». */
const FIRST_DAYS = 8

const KIND_LABELS = { single: null, pair_free: 'Binôme libre', pair_fixed: 'Binômes imposés' }

export function CalendarSection() {
  const calendar = useCalendar()
  const [showAll, setShowAll] = useState(false)
  const days = calendar.data ?? []
  const visible = showAll ? days : days.slice(0, FIRST_DAYS)

  return (
    <Section id="admin-calendar" title="Calendrier">
      <p className="text-sm text-muted-foreground">
        Les questions des prochains jours, visibles par toi seul. Les jours sans question d'un
        membre, une question de ChatGPT est déjà prévue : tu peux la modifier ou en tirer une autre.
        Si quelqu'un programme ce jour-là, sa question passe devant.
      </p>
      {calendar.isPending && <Loading />}
      {calendar.isError && <LoadError />}
      {calendar.data && (
        <>
          <ul className="flex flex-col divide-y rounded-xl border">
            {visible.map((day, index) => (
              <li key={day.day}>
                <CalendarRow day={day} isToday={index === 0} />
              </li>
            ))}
          </ul>
          {days.length > FIRST_DAYS && (
            <Button variant="ghost" className="self-center" onClick={() => setShowAll((v) => !v)}>
              {showAll ? 'Voir moins' : `Voir les ${days.length} jours`}
            </Button>
          )}
        </>
      )}
    </Section>
  )
}

function CalendarRow({ day, isToday }: { day: CalendarDay; isToday: boolean }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(day.text ?? '')
  const updateQuestion = useUpdateQuestionText()
  const updateFallback = useUpdateFallback()
  const reroll = useRerollFallback()
  const update = day.isFallback ? updateFallback : updateQuestion
  const reason =
    adminErrorReason(updateQuestion.error) ??
    adminErrorReason(updateFallback.error) ??
    adminErrorReason(reroll.error)
  const editable = !isToday && day.questionId !== null
  const kindLabel = day.kind ? KIND_LABELS[day.kind] : null
  const label = `${isToday ? 'Aujourd’hui, ' : ''}${formatQuestionDate(day.day)}`

  return (
    <article className="flex flex-col gap-2 p-3" aria-label={label}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
        <span className="font-semibold first-letter:uppercase">{label}</span>
        {day.questionId && (
          <span
            className={cn(
              'rounded px-1.5 py-0.5 font-medium',
              day.isFallback ? 'bg-muted text-muted-foreground' : 'bg-primary/10 text-primary',
            )}
          >
            {day.isFallback ? 'ChatGPT' : `Question de ${day.authorName ?? '?'}`}
            {day.planned && ' · prévue'}
          </span>
        )}
        {kindLabel && <span className="text-muted-foreground">{kindLabel}</span>}
        {isToday && day.questionId && <span className="text-muted-foreground">publiée</span>}
      </div>

      {day.questionId === null ? (
        <p className="text-sm text-muted-foreground">
          Aucune question : la banque de secours est vide.
        </p>
      ) : editing ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            update.mutate(
              { id: day.questionId!, text: draft.trim() },
              { onSuccess: () => setEditing(false) },
            )
          }}
        >
          <textarea
            aria-label={`Texte de la question du ${formatQuestionDate(day.day)}`}
            value={draft}
            rows={2}
            maxLength={TEXT_MAX}
            onChange={(event) => setDraft(event.target.value)}
            className="rounded-lg border bg-background p-2 text-base outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(false)}>
              Annuler
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={update.isPending || draft.trim().length < TEXT_MIN}
            >
              Enregistrer
            </Button>
          </div>
        </form>
      ) : (
        <p className="text-sm font-medium">{day.text}</p>
      )}

      {editable && !editing && (
        <div className="flex justify-end gap-2">
          {day.planned && (
            <Button
              variant="ghost"
              size="sm"
              disabled={reroll.isPending}
              onClick={() => reroll.mutate(day.day)}
            >
              <Shuffle />
              Autre question
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              updateQuestion.reset()
              updateFallback.reset()
              setDraft(day.text ?? '')
              setEditing(true)
            }}
          >
            Modifier
          </Button>
        </div>
      )}

      {reason && <ErrorMessage>{ADMIN_ERROR_MESSAGES[reason]}</ErrorMessage>}
    </article>
  )
}
