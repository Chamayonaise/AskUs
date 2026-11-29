import { Button } from '@/components/ui/button'
import { questionKeys, useTodayQuestion } from '@/features/questions/hooks'
import { PushPrompt } from '@/features/push/PushPrompt'
import { QuestionView } from '@/features/questions/QuestionView'

export function TodayPage() {
  const today = useTodayQuestion()

  if (today.isPending) {
    return (
      <div
        className="flex flex-1 flex-col gap-4 py-4"
        aria-busy="true"
        aria-label="Chargement de la question"
      >
        <div className="h-4 w-40 animate-pulse rounded bg-muted" />
        <div className="h-16 animate-pulse rounded-lg bg-muted" />
        <div className="h-6 w-32 animate-pulse rounded bg-muted" />
      </div>
    )
  }

  if (today.isError) {
    return (
      <section className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
        <h1 className="text-xl font-bold">Impossible de charger la question</h1>
        <p className="text-muted-foreground">Vérifie ta connexion internet.</p>
        <Button onClick={() => void today.refetch()}>Réessayer</Button>
      </section>
    )
  }

  if (!today.data) {
    return (
      <section className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
        <p className="text-xs font-semibold tracking-widest text-muted-foreground uppercase">
          Question du jour
        </p>
        <h1 className="text-2xl font-extrabold">Pas de question aujourd'hui</h1>
        <p className="text-muted-foreground">
          Personne n'a programmé de question et la banque de secours est vide. Reviens demain !
        </p>
      </section>
    )
  }

  return (
    <>
      <PushPrompt />
      <QuestionView
        question={today.data}
        questionKey={questionKeys.today}
        label="Question du jour"
      />
    </>
  )
}
