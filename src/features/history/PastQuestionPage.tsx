import { ChevronLeft } from 'lucide-react'
import { Link, Navigate, useParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { questionKeys, useQuestionByDate, useTodayQuestion } from '@/features/questions/hooks'
import { QuestionView } from '@/features/questions/QuestionView'

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

/** /q/:date : une question passée, même logique que la question du jour (voter pour voir). */
export function PastQuestionPage() {
  const { date = '' } = useParams()
  const valid = ISO_DATE.test(date)
  const question = useQuestionByDate(date, { enabled: valid })
  // Le « jour » vient de la base : si cette date est celle de la question du jour, on y renvoie.
  const today = useTodayQuestion()

  if (today.data && today.data.scheduledDate === date) return <Navigate to="/" replace />

  const back = (
    <Link
      to="/historique"
      aria-label="Retour à l'historique"
      className="inline-flex items-center gap-1 self-start text-sm text-muted-foreground hover:text-foreground"
    >
      <ChevronLeft className="size-4" aria-hidden />
      Historique
    </Link>
  )

  if (valid && question.isPending) {
    return (
      <div
        className="flex flex-1 flex-col gap-4 py-4"
        aria-busy="true"
        aria-label="Chargement de la question"
      >
        {back}
        <div className="h-16 animate-pulse rounded-lg bg-muted" />
      </div>
    )
  }

  if (valid && question.isError) {
    return (
      <div className="flex flex-1 flex-col gap-4 py-4">
        {back}
        <p className="text-muted-foreground">Impossible de charger la question.</p>
        <Button className="self-start" onClick={() => void question.refetch()}>
          Réessayer
        </Button>
      </div>
    )
  }

  if (!valid || !question.data) {
    return (
      <div className="flex flex-1 flex-col gap-4 py-4">
        {back}
        <h1 className="text-xl font-bold">Pas de question ce jour-là</h1>
        <p className="text-muted-foreground">Aucune question n'a été posée à cette date.</p>
      </div>
    )
  }

  return (
    <div className="flex flex-1 flex-col pt-2">
      {back}
      <QuestionView
        question={question.data}
        questionKey={questionKeys.byDate(date)}
        label="Question passée"
      />
    </div>
  )
}
