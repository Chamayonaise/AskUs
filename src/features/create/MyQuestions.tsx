import { ArrowUpDown, ChevronDown, ChevronUp, GripVertical } from 'lucide-react'
import { Reorder, useDragControls } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import type { MemberSummary } from '@/features/questions/api'
import { formatQuestionDate } from '@/lib/dates'
import { CREATE_ERROR_MESSAGES, type UpcomingQuestion } from './api'
import {
  errorReason,
  useDeleteQuestion,
  useMyUpcoming,
  useReorderMyQuestions,
  useUpdateQuestionText,
} from './hooks'
import { moveItem } from './order'
import { TEXT_MAX, TEXT_MIN } from './schema'

const KIND_LABELS = {
  single: 'Une personne',
  pair_free: 'Binôme libre',
  pair_fixed: 'Binômes imposés',
}

export function MyQuestions({ members }: { members: MemberSummary[] }) {
  const upcoming = useMyUpcoming()
  const reorder = useReorderMyQuestions()
  const [reordering, setReordering] = useState(false)
  const names = new Map(members.map((member) => [member.id, member.display_name]))
  const reorderReason = errorReason(reorder.error)
  const canReorder = (upcoming.data?.length ?? 0) >= 2

  return (
    <section className="flex flex-col gap-3" aria-labelledby="my-questions-title">
      <div className="flex items-center justify-between gap-2">
        <h2 id="my-questions-title" className="text-lg font-bold">
          Mes questions programmées
        </h2>
        {canReorder && !reordering && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              reorder.reset()
              setReordering(true)
            }}
          >
            <ArrowUpDown aria-hidden />
            Réorganiser
          </Button>
        )}
      </div>
      {upcoming.isPending && <div className="h-20 animate-pulse rounded-xl bg-muted" />}
      {upcoming.isError && (
        <p className="text-sm text-muted-foreground">Impossible de charger tes questions.</p>
      )}
      {upcoming.data?.length === 0 && (
        <p className="text-sm text-muted-foreground">
          Aucune pour l'instant. Personne d'autre ne les voit avant le jour J.
        </p>
      )}
      {reorderReason && !reordering && (
        <p role="alert" className="text-sm text-destructive">
          {reorderReason === 'generic'
            ? 'Le nouvel ordre n’a pas pu être enregistré. Vérifie ta connexion et réessaie.'
            : CREATE_ERROR_MESSAGES[reorderReason]}
        </p>
      )}
      {upcoming.data && canReorder && reordering ? (
        <ReorderQuestions
          questions={upcoming.data}
          onCancel={() => setReordering(false)}
          onSave={(ordered) => {
            // Mise à jour optimiste : la liste affiche tout de suite le nouvel ordre.
            reorder.mutate(ordered)
            setReordering(false)
          }}
        />
      ) : (
        upcoming.data &&
        upcoming.data.length > 0 && (
          <ul className="flex flex-col gap-2">
            {upcoming.data.map((question) => (
              <li key={question.id}>
                <MyQuestion question={question} names={names} />
              </li>
            ))}
          </ul>
        )
      )}
    </section>
  )
}

/**
 * Mode « Réorganiser » : les dates restent à leur place, les questions changent de jour.
 * Glisser-déposer (poignée, pour ne pas gêner le défilement sur mobile) ou flèches.
 */
function ReorderQuestions({
  questions,
  onCancel,
  onSave,
}: {
  questions: UpcomingQuestion[]
  onCancel: () => void
  onSave: (ordered: UpcomingQuestion[]) => void
}) {
  const [order, setOrder] = useState(questions)
  const dates = questions.map((question) => question.scheduled_date).toSorted()
  const changed = order.some((question, index) => question.id !== questions[index]?.id)
  const move = (from: number, to: number) => setOrder((current) => moveItem(current, from, to))

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        Fais glisser tes questions ou utilise les flèches : les dates restent les mêmes, ce sont tes
        questions qui changent de jour. Mets ta préférée en haut !
      </p>
      <Reorder.Group
        axis="y"
        values={order}
        onReorder={setOrder}
        className="flex flex-col gap-2"
        aria-label="Ordre de mes questions"
      >
        {order.map((question, index) => (
          <ReorderRow
            key={question.id}
            question={question}
            date={dates[index] ?? question.scheduled_date}
            isFirst={index === 0}
            isLast={index === order.length - 1}
            onUp={() => move(index, index - 1)}
            onDown={() => move(index, index + 1)}
          />
        ))}
      </Reorder.Group>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onCancel}>
          Annuler
        </Button>
        <Button disabled={!changed} onClick={() => onSave(order)}>
          Enregistrer l’ordre
        </Button>
      </div>
    </div>
  )
}

function ReorderRow({
  question,
  date,
  isFirst,
  isLast,
  onUp,
  onDown,
}: {
  question: UpcomingQuestion
  date: string
  isFirst: boolean
  isLast: boolean
  onUp: () => void
  onDown: () => void
}) {
  const controls = useDragControls()
  const label = formatQuestionDate(date)

  return (
    <Reorder.Item
      value={question}
      dragListener={false}
      dragControls={controls}
      className="flex items-center gap-1 rounded-xl border bg-background p-2"
      aria-label={`${label} : ${question.text}`}
    >
      <div
        aria-hidden
        className="flex cursor-grab touch-none items-center self-stretch px-1 text-muted-foreground active:cursor-grabbing"
        onPointerDown={(event) => controls.start(event)}
      >
        <GripVertical className="size-5" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-xs font-medium text-muted-foreground first-letter:uppercase">
          {label}
        </span>
        <span className="font-semibold break-words">{question.text}</span>
      </div>
      <div className="flex flex-col">
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Avancer « ${question.text} »`}
          disabled={isFirst}
          onClick={onUp}
        >
          <ChevronUp aria-hidden />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Reculer « ${question.text} »`}
          disabled={isLast}
          onClick={onDown}
        >
          <ChevronDown aria-hidden />
        </Button>
      </div>
    </Reorder.Item>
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
  // Champ non contrôlé, comme celui de « Créer une question » : React ne réécrit jamais le
  // texte pendant la saisie (sur iOS, appli installée, la frappe était perdue).
  const textRef = useRef<HTMLTextAreaElement>(null)
  const [draftLength, setDraftLength] = useState(question.text.trim().length)
  const update = useUpdateQuestionText()
  const remove = useDeleteQuestion()
  const reason = errorReason(update.error) ?? errorReason(remove.error)
  const canSave = !update.isPending && draftLength >= TEXT_MIN

  // Curseur en fin de texte à l'ouverture du champ (une seule fois, jamais pendant la saisie).
  useEffect(() => {
    const node = textRef.current
    if (editing && node) node.setSelectionRange(node.value.length, node.value.length)
  }, [editing])

  function cancel() {
    setEditing(false)
    setDraftLength(question.text.trim().length)
  }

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
              { id: question.id, text: (textRef.current?.value ?? question.text).trim() },
              { onSuccess: () => setEditing(false) },
            )
          }}
        >
          <textarea
            aria-label="Texte de la question"
            ref={textRef}
            defaultValue={question.text}
            onInput={(event) => setDraftLength(event.currentTarget.value.trim().length)}
            // Le champ apparaît après un appui sur « Modifier le texte » : on y place directement
            // le curseur, en fin de texte (une seule fois, à l'ouverture).
            autoFocus
            // Application installée sur iOS : le clavier n'a pas de bouton « OK » et toucher
            // ailleurs ne le ferme pas. La touche Entrée enregistre donc (ou ferme le clavier
            // si le texte est trop court) au lieu d'ajouter un retour à la ligne.
            enterKeyHint="done"
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                cancel()
                return
              }
              if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
              event.preventDefault()
              if (canSave) event.currentTarget.form?.requestSubmit()
              else event.currentTarget.blur()
            }}
            rows={3}
            maxLength={TEXT_MAX}
            className="rounded-lg border bg-background p-2 text-base outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={cancel}>
              Annuler
            </Button>
            <Button type="submit" disabled={!canSave}>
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
