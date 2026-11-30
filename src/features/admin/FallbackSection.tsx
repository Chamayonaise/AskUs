import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { TEXT_MAX, TEXT_MIN } from '@/features/create/schema'
import { cn } from '@/lib/utils'
import { ADMIN_ERROR_MESSAGES, type FallbackQuestion } from './api'
import {
  adminErrorReason,
  useAddFallback,
  useDeleteFallback,
  useFallbackBank,
  useUpdateFallback,
} from './hooks'
import { ErrorMessage, LoadError, Loading, Section, StatusMessage } from './Section'
import { parseLines } from './utils'

type FallbackKind = 'single' | 'pair_free'

const KINDS: { value: FallbackKind; label: string }[] = [
  { value: 'single', label: 'Une personne' },
  { value: 'pair_free', label: 'Binôme libre' },
]

const plural = (count: number, word: string) => `${count} ${word}${count > 1 ? 's' : ''}`

export function FallbackSection() {
  const bank = useFallbackBank()
  const [filter, setFilter] = useState('')
  const needle = filter.trim().toLowerCase()
  const visible = bank.data?.filter((question) => question.text.toLowerCase().includes(needle))

  return (
    <Section id="admin-fallback" title="Banque de secours">
      <p className="text-sm text-muted-foreground">
        Les jours où personne n'a programmé de question, l'app en tire une ici au hasard (« Question
        de ChatGPT »). La banque est commune à tous tes groupes : la liste montre les questions que
        ce groupe n'a pas encore eues.
      </p>
      <AddFallbackForm />
      {bank.isPending && <Loading />}
      {bank.isError && <LoadError />}
      {bank.data && (
        <>
          <input
            type="search"
            aria-label="Filtrer la banque de secours"
            placeholder={`Chercher parmi ${plural(bank.data.length, 'question')}`}
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            className="rounded-lg border bg-background px-3 py-2 text-base"
          />
          {visible?.length === 0 && (
            <p className="text-sm text-muted-foreground">Aucune question ne correspond.</p>
          )}
          <ul className="flex flex-col divide-y rounded-xl border">
            {visible?.map((question) => (
              <li key={question.id}>
                <FallbackRow question={question} />
              </li>
            ))}
          </ul>
        </>
      )}
    </Section>
  )
}

function AddFallbackForm() {
  const add = useAddFallback()
  const [input, setInput] = useState('')
  const [kind, setKind] = useState<FallbackKind>('single')
  const [result, setResult] = useState<{ added: number; ignored: number } | null>(null)
  const lines = parseLines(input)
  const invalid = lines.filter((line) => line.length < TEXT_MIN || line.length > TEXT_MAX)
  const reason = adminErrorReason(add.error)

  return (
    <form
      className="flex flex-col gap-2 rounded-xl border p-3"
      onSubmit={(event) => {
        event.preventDefault()
        setResult(null)
        add.mutate(
          { texts: lines, kind },
          {
            onSuccess: (added) => {
              setResult({ added, ignored: lines.length - added })
              setInput('')
            },
          },
        )
      }}
    >
      <label htmlFor="fallback-input" className="text-sm font-medium">
        Ajouter des questions (une par ligne)
      </label>
      <textarea
        id="fallback-input"
        rows={4}
        value={input}
        onChange={(event) => setInput(event.target.value)}
        placeholder={'Qui est le plus susceptible de…\nQui a le pire…'}
        className="rounded-lg border bg-background p-2 text-base outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      />
      <div
        className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1"
        role="group"
        aria-label="Type de réponse"
      >
        {KINDS.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={kind === option.value}
            onClick={() => setKind(option.value)}
            className={cn(
              'rounded-lg px-1 py-1.5 text-xs font-medium transition-colors',
              kind === option.value ? 'bg-background shadow-sm' : 'text-muted-foreground',
            )}
          >
            {option.label}
          </button>
        ))}
      </div>
      {invalid.length > 0 && (
        <ErrorMessage>
          {plural(invalid.length, 'ligne')} hors {TEXT_MIN}-{TEXT_MAX} caractères : « {invalid[0]} »
        </ErrorMessage>
      )}
      {reason && <ErrorMessage>{ADMIN_ERROR_MESSAGES[reason]}</ErrorMessage>}
      {result && (
        <StatusMessage>
          {result.added === 0
            ? 'Aucune question ajoutée'
            : `${plural(result.added, 'question')} ajoutée${result.added > 1 ? 's' : ''}`}
          {result.ignored > 0 &&
            ` (${plural(result.ignored, 'doublon')} ignoré${result.ignored > 1 ? 's' : ''})`}
          .
        </StatusMessage>
      )}
      <Button
        type="submit"
        className="self-end"
        disabled={add.isPending || lines.length === 0 || invalid.length > 0}
      >
        {lines.length > 1 ? `Ajouter ${lines.length} questions` : 'Ajouter'}
      </Button>
    </form>
  )
}

function FallbackRow({ question }: { question: FallbackQuestion }) {
  const [mode, setMode] = useState<'view' | 'edit' | 'delete'>('view')
  const [draft, setDraft] = useState(question.text)
  const update = useUpdateFallback()
  const remove = useDeleteFallback()
  const reason = adminErrorReason(update.error) ?? adminErrorReason(remove.error)
  const draftLength = draft.trim().length

  return (
    <article className="flex flex-col gap-2 p-3" aria-label={question.text}>
      {mode === 'edit' ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            update.mutate(
              { id: question.id, text: draft.trim() },
              { onSuccess: () => setMode('view') },
            )
          }}
        >
          <textarea
            aria-label="Texte de la question de secours"
            value={draft}
            rows={2}
            maxLength={TEXT_MAX}
            onChange={(event) => setDraft(event.target.value)}
            className="rounded-lg border bg-background p-2 text-base outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setMode('view')}>
              Annuler
            </Button>
            <Button type="submit" disabled={update.isPending || draftLength < TEXT_MIN}>
              Enregistrer
            </Button>
          </div>
        </form>
      ) : (
        <p className="text-sm">
          {question.text}
          {question.kind === 'pair_free' && (
            <span className="ml-2 text-xs text-muted-foreground">(binôme)</span>
          )}
        </p>
      )}

      {mode === 'delete' && (
        <div className="flex items-center justify-end gap-2">
          <span className="text-sm">Supprimer ?</span>
          <Button variant="ghost" size="sm" onClick={() => setMode('view')}>
            Non
          </Button>
          <Button
            variant="destructive"
            size="sm"
            disabled={remove.isPending}
            onClick={() => remove.mutate(question.id, { onError: () => setMode('view') })}
          >
            Oui, supprimer
          </Button>
        </div>
      )}

      {mode === 'view' && (
        <div className="flex justify-end gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              remove.reset()
              setMode('delete')
            }}
          >
            Supprimer
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              update.reset()
              setDraft(question.text)
              setMode('edit')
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
