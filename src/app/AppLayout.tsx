import { Outlet } from 'react-router'

export function AppLayout() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
      <header className="py-2">
        <span className="text-lg font-extrabold tracking-tight text-primary">Ask Us</span>
      </header>
      <main className="flex flex-1 flex-col">
        <Outlet />
      </main>
    </div>
  )
}
