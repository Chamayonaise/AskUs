import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  createQuestion,
  CreateFailure,
  deleteQuestion,
  fetchCurrentDay,
  fetchMyUpcoming,
  fetchTakenDates,
  reorderMyQuestions,
  type UpcomingQuestion,
  updateQuestionText,
} from './api'
import { assignDates } from './order'

export const createKeys = {
  currentDay: ['current-day'] as const,
  taken: (from: string, to: string) => ['taken', from, to] as const,
  takenAll: ['taken'] as const,
  myUpcoming: ['my-upcoming'] as const,
}

export function useCurrentDay() {
  return useQuery({ queryKey: createKeys.currentDay, queryFn: fetchCurrentDay, staleTime: 60_000 })
}

export function useTakenDates(range: { from: string; to: string } | null) {
  return useQuery({
    queryKey: createKeys.taken(range?.from ?? '', range?.to ?? ''),
    queryFn: () => fetchTakenDates(range!.from, range!.to),
    enabled: range !== null && range.from <= range.to,
  })
}

export function useMyUpcoming() {
  return useQuery({ queryKey: createKeys.myUpcoming, queryFn: fetchMyUpcoming })
}

function useRefreshCalendar() {
  const queryClient = useQueryClient()
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: createKeys.takenAll }),
      queryClient.invalidateQueries({ queryKey: createKeys.myUpcoming }),
    ])
}

export function useCreateQuestion() {
  const refresh = useRefreshCalendar()
  return useMutation({
    mutationFn: createQuestion,
    onSettled: refresh,
  })
}

export function useUpdateQuestionText() {
  const refresh = useRefreshCalendar()
  return useMutation({
    mutationFn: ({ id, text }: { id: string; text: string }) => updateQuestionText(id, text),
    onSettled: refresh,
  })
}

export function useDeleteQuestion() {
  const refresh = useRefreshCalendar()
  return useMutation({ mutationFn: deleteQuestion, onSettled: refresh })
}

/** Enregistre un nouvel ordre ; la liste est mise à jour tout de suite (rollback si refus). */
export function useReorderMyQuestions() {
  const queryClient = useQueryClient()
  const refresh = useRefreshCalendar()
  return useMutation({
    mutationFn: (ordered: UpcomingQuestion[]) =>
      reorderMyQuestions(ordered.map((question) => question.id)),
    onMutate: async (ordered) => {
      await queryClient.cancelQueries({ queryKey: createKeys.myUpcoming })
      const previous = queryClient.getQueryData<UpcomingQuestion[]>(createKeys.myUpcoming)
      queryClient.setQueryData(createKeys.myUpcoming, assignDates(ordered))
      return { previous }
    },
    onError: (_error, _ordered, context) => {
      if (context?.previous) queryClient.setQueryData(createKeys.myUpcoming, context.previous)
    },
    onSettled: refresh,
  })
}

export function errorReason(error: unknown) {
  return error instanceof CreateFailure ? error.reason : error ? 'generic' : null
}
