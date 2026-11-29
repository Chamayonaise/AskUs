import { CalendarCheck, ChevronLeft, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  addDays,
  addMonths,
  firstFreeDay,
  formatMonth,
  formatQuestionDate,
  monthGrid,
  monthOf,
} from '@/lib/dates'
import { cn } from '@/lib/utils'
import { useTakenDates } from './hooks'

const WEEKDAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D']
/** Horizon de programmation (taken_dates accepte au plus un an). */
export const MAX_DAYS_AHEAD = 365

type Props = {
  /** Jour de référence renvoyé par la base. */
  today: string
  value: string
  onChange: (date: string) => void
  /** Dates de mes propres questions programmées. */
  mine: ReadonlySet<string>
  invalid?: boolean
}

export function DatePicker({ today, value, onChange, mine, invalid }: Props) {
  const first = addDays(today, 1)
  const last = addDays(today, MAX_DAYS_AHEAD)
  const [month, setMonth] = useState(() => monthOf(value || first))

  // Une seule requête pour tout l'horizon (au plus 365 dates) : elle sert au calendrier
  // et au calcul du prochain jour libre.
  const taken = useTakenDates({ from: first, to: last })
  const takenSet = new Set(taken.data ?? [])
  const nextFree = taken.data ? firstFreeDay(first, last, takenSet) : null

  function pick(day: string) {
    onChange(day)
    setMonth(monthOf(day))
  }

  return (
    <div
      className={cn('rounded-xl border p-3', invalid && 'border-destructive')}
      aria-busy={taken.isPending || undefined}
    >
      {nextFree && (
        <button
          type="button"
          onClick={() => pick(nextFree)}
          aria-pressed={value === nextFree}
          className={cn(
            'mb-3 flex w-full items-center gap-2 rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-left text-sm transition-colors hover:bg-primary/15',
            value === nextFree && 'border-primary',
          )}
        >
          <CalendarCheck className="size-4 shrink-0 text-primary" aria-hidden />
          <span>
            Prochain jour libre :{' '}
            <strong className="font-semibold">{formatQuestionDate(nextFree)}</strong>
          </span>
        </button>
      )}

      <div className="mb-2 flex items-center justify-between">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Mois précédent"
          disabled={month <= monthOf(first)}
          onClick={() => setMonth((current) => addMonths(current, -1))}
        >
          <ChevronLeft />
        </Button>
        <span className="font-semibold first-letter:uppercase" aria-live="polite">
          {formatMonth(month)}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Mois suivant"
          disabled={month >= monthOf(last)}
          onClick={() => setMonth((current) => addMonths(current, 1))}
        >
          <ChevronRight />
        </Button>
      </div>

      <table className="w-full table-fixed border-collapse text-center text-sm" role="grid">
        <thead>
          <tr>
            {WEEKDAYS.map((day, index) => (
              <th
                key={index}
                scope="col"
                className="pb-1 text-xs font-medium text-muted-foreground"
              >
                {day}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {monthGrid(month).map((week, index) => (
            <tr key={index}>
              {week.map((day, dayIndex) => {
                if (!day) return <td key={dayIndex} />
                const isMine = mine.has(day)
                const isTakenByOther = takenSet.has(day) && !isMine
                const outOfRange = day < first || day > last
                const disabled = outOfRange || isTakenByOther || isMine
                const selected = value === day
                const status = isMine
                  ? ', ta question est déjà programmée'
                  : isTakenByOther
                    ? ', date déjà prise'
                    : outOfRange
                      ? ', indisponible'
                      : ''
                return (
                  <td key={day} className="p-0.5">
                    <button
                      type="button"
                      disabled={disabled}
                      aria-pressed={selected}
                      aria-label={`${formatQuestionDate(day)}${status}`}
                      onClick={() => pick(day)}
                      className={cn(
                        'relative flex aspect-square w-full items-center justify-center rounded-lg tabular-nums transition-colors',
                        selected && 'bg-primary font-semibold text-primary-foreground',
                        !selected && !disabled && 'hover:bg-muted',
                        outOfRange && 'text-muted-foreground/40',
                        isTakenByOther && 'text-muted-foreground line-through',
                        isMine && 'font-semibold text-primary',
                      )}
                    >
                      {Number(day.slice(8))}
                      {isMine && (
                        <span
                          className="absolute bottom-1 size-1 rounded-full bg-primary"
                          aria-hidden
                        />
                      )}
                    </button>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>

      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span>
          <span className="line-through">12</span> déjà prise
        </span>
        <span>
          <span className="font-semibold text-primary">12</span> ta question
        </span>
      </p>
    </div>
  )
}
