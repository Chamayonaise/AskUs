import type { ReactNode } from 'react'

export function Section({
  id,
  title,
  children,
}: {
  id: string
  title: string
  children: ReactNode
}) {
  return (
    <section className="flex flex-col gap-3" aria-labelledby={id}>
      <h2 id={id} className="text-lg font-bold">
        {title}
      </h2>
      {children}
    </section>
  )
}

export function Loading() {
  return <div className="h-24 animate-pulse rounded-xl bg-muted" aria-busy="true" />
}

export function LoadError() {
  return <p className="text-sm text-muted-foreground">Impossible de charger cette partie.</p>
}

export function ErrorMessage({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="text-sm text-destructive">
      {children}
    </p>
  )
}

export function StatusMessage({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="rounded-lg border border-primary/30 bg-primary/10 p-3 text-sm">
      {children}
    </p>
  )
}
