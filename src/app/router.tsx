import { createBrowserRouter, type RouteObject } from 'react-router'
import { JoinPage } from '@/features/auth/JoinPage'
import { LoginPage } from '@/features/auth/LoginPage'
import { RequireMember } from '@/features/auth/RequireMember'
import { CreatePage } from '@/features/create/CreatePage'
import { HistoryPage } from '@/features/history/HistoryPage'
import { PastQuestionPage } from '@/features/history/PastQuestionPage'
import { TodayPage } from '@/features/today/TodayPage'
import { AppLayout } from './AppLayout'
import { NotFoundPage } from './NotFoundPage'

export const routes: RouteObject[] = [
  { path: '/login', element: <LoginPage /> },
  { path: '/rejoindre', element: <JoinPage /> },
  {
    element: <RequireMember />,
    children: [
      {
        element: <AppLayout />,
        children: [
          { index: true, element: <TodayPage /> },
          { path: 'historique', element: <HistoryPage /> },
          { path: 'q/:date', element: <PastQuestionPage /> },
          { path: 'creer', element: <CreatePage /> },
          // Chargée à la demande : seul l'admin y va.
          { path: 'admin', lazy: () => import('@/features/admin/AdminPage') },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
]

export const router = createBrowserRouter(routes)
