import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { Controller, FormProvider, useForm, useWatch } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { useCurrentMember } from '@/features/auth/useCurrentMember'
import { useMembers } from '@/features/questions/hooks'
import { formatQuestionDate } from '@/lib/dates'
import type { QuestionKind } from '@/lib/results'
import { cn } from '@/lib/utils'
import { CREATE_ERROR_MESSAGES } from './api'
import { DatePicker } from './DatePicker'
import { errorReason, useCreateQuestion, useCurrentDay, useMyUpcoming } from './hooks'
import { MyQuestions } from './MyQuestions'
import { PairsEditor } from './PairsEditor'
import { newQuestionSchema, TEXT_MAX, type NewQuestionForm } from './schema'

const KINDS: { value: QuestionKind; label: string; hint: string }[] = [
  { value: 'single', label: 'Une personne', hint: 'On vote pour une personne.' },
  { value: 'pair_free', label: 'Binôme libre', hint: 'On choisit librement deux personnes.' },
  {
    value: 'pair_fixed',
    label: 'Binômes imposés',
    hint: 'On choisit parmi les binômes que tu proposes.',
  },
]

const EMPTY: NewQuestionForm = { text: '', kind: 'single', date: '', pairs: [] }

export function CreatePage() {
  const { data: me } = useCurrentMember()
  if (me?.is_observer) {
    return (
      <div className="flex flex-1 flex-col gap-3 py-4">
        <h1 className="text-2xl font-extrabold">Créer une question</h1>
        <p className="text-muted-foreground">
          Tu observes ce groupe sans en faire partie : tu ne poses pas de question, ton nom
          apparaîtrait. Tu peux corriger le calendrier et la banque de secours depuis
          l'administration.
        </p>
      </div>
    )
  }
  return <CreateForm />
}

function CreateForm() {
  const today = useCurrentDay()
  const members = useMembers()
  const upcoming = useMyUpcoming()
  const create = useCreateQuestion()
  const [created, setCreated] = useState<string | null>(null)

  const form = useForm({ resolver: zodResolver(newQuestionSchema), defaultValues: EMPTY })
  const { register, control, handleSubmit, formState, setValue, getValues, setError, reset } = form
  const kind = useWatch({ control, name: 'kind' })
  const text = useWatch({ control, name: 'text' })

  const mine = new Set(upcoming.data?.map((question) => question.scheduled_date) ?? [])

  function chooseKind(value: QuestionKind) {
    setValue('kind', value)
    if (value === 'pair_fixed' && getValues('pairs').length === 0) {
      setValue('pairs', [
        { memberA: '', memberB: '' },
        { memberA: '', memberB: '' },
      ])
    }
  }

  const onSubmit = handleSubmit((values) => {
    setCreated(null)
    create.mutate(values, {
      onSuccess: () => {
        setCreated(values.date)
        reset(EMPTY)
      },
      onError: (error) => {
        if (errorReason(error) === 'date_taken') {
          setError('date', { message: CREATE_ERROR_MESSAGES.date_taken })
        }
      },
    })
  })

  const submitError = errorReason(create.error)

  if (today.isPending || members.isPending) {
    return (
      <div
        className="mt-4 h-64 animate-pulse rounded-xl bg-muted"
        aria-busy="true"
        aria-label="Chargement"
      />
    )
  }
  if (today.isError || members.isError) {
    return (
      <p className="py-10 text-center text-muted-foreground">
        Impossible de charger la page. Vérifie ta connexion.
      </p>
    )
  }

  return (
    <div className="flex flex-1 flex-col gap-8 py-4">
      <FormProvider {...form}>
        <form className="flex flex-col gap-5" onSubmit={(event) => void onSubmit(event)} noValidate>
          <h1 className="text-2xl font-extrabold">Créer une question</h1>

          {created && (
            <p
              role="status"
              className="rounded-lg border border-primary/30 bg-primary/10 p-3 text-sm"
            >
              Question programmée pour <strong>{formatQuestionDate(created)}</strong>. Personne
              d'autre ne la verra avant ce jour-là.
            </p>
          )}

          <div className="flex flex-col gap-1.5">
            <label htmlFor="question-text" className="text-sm font-medium">
              Question
            </label>
            <textarea
              id="question-text"
              {...register('text')}
              rows={3}
              maxLength={TEXT_MAX}
              placeholder="Qui est le plus susceptible de…"
              aria-invalid={formState.errors.text ? true : undefined}
              aria-describedby="question-text-help"
              // Application installée sur iOS : le clavier n'a pas de bouton « OK » ; Entrée
              // le ferme (une question tient sur une ligne).
              enterKeyHint="done"
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
                event.preventDefault()
                event.currentTarget.blur()
              }}
              className="rounded-lg border bg-background p-3 text-base outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive"
            />
            <span id="question-text-help" className="flex justify-between text-xs">
              <span className="text-destructive">{formState.errors.text?.message}</span>
              <span className="text-muted-foreground tabular-nums">
                {text.trim().length}/{TEXT_MAX}
              </span>
            </span>
          </div>

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-medium">Type de réponse</legend>
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1">
              {KINDS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={kind === option.value}
                  onClick={() => chooseKind(option.value)}
                  className={cn(
                    'rounded-lg px-1 py-2 text-xs font-medium transition-colors',
                    kind === option.value ? 'bg-background shadow-sm' : 'text-muted-foreground',
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              {KINDS.find((option) => option.value === kind)?.hint}
            </p>
          </fieldset>

          {kind === 'pair_fixed' && <PairsEditor members={members.data} />}

          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium" id="date-label">
              Date de publication
            </span>
            <Controller
              control={control}
              name="date"
              render={({ field, fieldState }) => (
                <DatePicker
                  today={today.data}
                  value={field.value}
                  onChange={field.onChange}
                  mine={mine}
                  invalid={!!fieldState.error}
                />
              )}
            />
            <p className="text-xs text-destructive">{formState.errors.date?.message}</p>
          </div>

          {submitError && submitError !== 'date_taken' && (
            <p
              role="alert"
              className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
            >
              {CREATE_ERROR_MESSAGES[submitError]}
            </p>
          )}

          <Button type="submit" size="lg" className="h-12 text-base" disabled={create.isPending}>
            {create.isPending ? 'Programmation…' : 'Programmer la question'}
          </Button>
        </form>
      </FormProvider>

      <MyQuestions members={members.data} />
    </div>
  )
}
