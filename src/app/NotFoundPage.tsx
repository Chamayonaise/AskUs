import { Link } from 'react-router'

export function NotFoundPage() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
      <h1 className="text-2xl font-bold">Page introuvable</h1>
      <Link to="/" className="text-primary underline underline-offset-4">
        Retour à la question du jour
      </Link>
    </div>
  )
}
