import { Plus, X } from 'lucide-react'
import { useFieldArray, useFormContext } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import type { MemberSummary } from '@/features/questions/api'
import { PAIRS_MAX, type NewQuestionForm } from './schema'

const selectClass =
  'h-10 min-w-0 flex-1 rounded-lg border bg-background px-2 text-base outline-none focus-visible:ring-3 focus-visible:ring-ring/50'

export function PairsEditor({ members }: { members: MemberSummary[] }) {
  const { control, register, formState } = useFormContext<NewQuestionForm>()
  const { fields, append, remove } = useFieldArray({ control, name: 'pairs' })
  const pairErrors = formState.errors.pairs

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-medium">Binômes proposés</legend>
      {fields.map((field, index) => (
        <div key={field.id} className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <select
              aria-label={`Binôme ${index + 1}, première personne`}
              className={selectClass}
              {...register(`pairs.${index}.memberA`)}
            >
              <option value="">Choisir…</option>
              {members.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.display_name}
                </option>
              ))}
            </select>
            <span aria-hidden className="text-muted-foreground">
              +
            </span>
            <select
              aria-label={`Binôme ${index + 1}, deuxième personne`}
              className={selectClass}
              {...register(`pairs.${index}.memberB`)}
            >
              <option value="">Choisir…</option>
              {members.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.display_name}
                </option>
              ))}
            </select>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Retirer le binôme ${index + 1}`}
              onClick={() => remove(index)}
            >
              <X />
            </Button>
          </div>
          {pairErrors?.[index]?.message && (
            <p className="text-xs text-destructive">{pairErrors[index]?.message}</p>
          )}
        </div>
      ))}
      {pairErrors?.root?.message && (
        <p className="text-xs text-destructive">{pairErrors.root.message}</p>
      )}
      {pairErrors?.message && <p className="text-xs text-destructive">{pairErrors.message}</p>}
      <Button
        type="button"
        variant="outline"
        className="self-start"
        disabled={fields.length >= PAIRS_MAX}
        onClick={() => append({ memberA: '', memberB: '' })}
      >
        <Plus /> Ajouter un binôme
      </Button>
    </fieldset>
  )
}
