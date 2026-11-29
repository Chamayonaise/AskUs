import { History, PlusCircle, Sun } from 'lucide-react'
import { NavLink } from 'react-router'
import { cn } from '@/lib/utils'

const TABS = [
  { to: '/', label: "Aujourd'hui", icon: Sun, end: true },
  { to: '/creer', label: 'Créer', icon: PlusCircle, end: false },
  { to: '/historique', label: 'Historique', icon: History, end: false },
] as const

/** Hauteur de la barre (hors zone de sécurité iOS), utilisée pour décaler les éléments collants. */
export const BOTTOM_NAV_HEIGHT = '4rem'

export function BottomNav() {
  return (
    <nav
      aria-label="Navigation principale"
      className="fixed inset-x-0 bottom-0 z-20 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
    >
      <ul className="mx-auto flex h-16 max-w-md">
        {TABS.map(({ to, label, icon: Icon, end }) => (
          <li key={to} className="flex-1">
            <NavLink
              to={to}
              end={end}
              className={({ isActive }) =>
                cn(
                  'flex h-full flex-col items-center justify-center gap-1 text-xs font-medium transition-colors',
                  isActive ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
                )
              }
            >
              <Icon className="size-5" aria-hidden />
              {label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  )
}
