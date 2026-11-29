import { useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query'
import { useEffect } from 'react'
import { supabase } from '@/lib/supabase'
import {
  castVote,
  CastVoteFailure,
  fetchMembers,
  fetchPairs,
  fetchTodayQuestion,
  fetchVotes,
  type Question,
  type VoteChoice,
} from './api'

export const questionKeys = {
  today: ['question', 'today'] as const,
  members: ['members'] as const,
  pairs: (questionId: string) => ['pairs', questionId] as const,
  votes: (questionId: string) => ['votes', questionId] as const,
}

export function useTodayQuestion() {
  return useQuery({ queryKey: questionKeys.today, queryFn: fetchTodayQuestion })
}

export function useMembers() {
  return useQuery({ queryKey: questionKeys.members, queryFn: fetchMembers, staleTime: 5 * 60_000 })
}

export function usePairs(question: Question) {
  return useQuery({
    queryKey: questionKeys.pairs(question.id),
    queryFn: () => fetchPairs(question.id),
    enabled: question.kind === 'pair_fixed',
    staleTime: Infinity,
  })
}

export function useVotes(question: Question, { paused }: { paused: boolean }) {
  return useQuery({
    queryKey: questionKeys.votes(question.id),
    queryFn: () => fetchVotes(question.id),
    // Inutile (et vide, à cause de la RLS) avant d'avoir voté. Pendant l'envoi du vote,
    // on attend la réponse du serveur pour ne pas afficher « 0 vote » une fraction de seconde.
    enabled: question.hasVoted && !paused,
  })
}

/**
 * Vote optimiste : la question passe tout de suite en « déjà voté » (écran de révélation),
 * avec retour en arrière si le serveur refuse.
 */
export function useCastVote(question: Question, questionKey: QueryKey) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (choice: VoteChoice) => castVote(question.id, choice),
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: questionKey })
      const previous = queryClient.getQueryData<Question | null>(questionKey)
      queryClient.setQueryData<Question | null>(questionKey, (current) =>
        current ? { ...current, hasVoted: true, voterCount: current.voterCount + 1 } : current,
      )
      return { previous }
    },
    onError: (error, _choice, context) => {
      // Déjà voté (autre onglet, double clic) : l'état « voté » est le bon, on ne revient pas en arrière.
      if (error instanceof CastVoteFailure && error.reason === 'already_voted') return
      queryClient.setQueryData(questionKey, context?.previous)
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: questionKey }),
        queryClient.invalidateQueries({ queryKey: questionKeys.votes(question.id) }),
      ]),
  })
}

/**
 * Résultats en direct : une fois qu'on a voté, chaque nouveau vote sur la question
 * déclenche un rafraîchissement. Realtime applique la RLS, donc rien n'arrive avant.
 */
export function useLiveVotes(question: Question, questionKey: QueryKey) {
  const queryClient = useQueryClient()
  const { id, hasVoted } = question
  // La clé peut être recréée à chaque rendu (ex. ['question', date]) : on s'abonne sur son
  // contenu, pas sur son identité, pour ne pas se réabonner en boucle.
  const keyHash = JSON.stringify(questionKey)

  useEffect(() => {
    if (!hasVoted) return
    const stableKey = JSON.parse(keyHash) as QueryKey
    const channel = supabase
      .channel(`votes:${id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'votes', filter: `question_id=eq.${id}` },
        () => {
          void queryClient.invalidateQueries({ queryKey: questionKeys.votes(id) })
          void queryClient.invalidateQueries({ queryKey: stableKey })
        },
      )
      .subscribe()
    return () => {
      void supabase.removeChannel(channel)
    }
  }, [id, hasVoted, queryClient, keyHash])
}
