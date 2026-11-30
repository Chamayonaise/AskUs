import { createBrowserRouter, type RouteObject } from 'react-router'
import { JoinPage } from '@/features/auth/JoinPage'
import { LoginPage } from '@/features/auth/LoginPage'
import { RequireMember } from '@/features/auth/RequireMember'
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
          // Pages secondaires chargées à la demande : la page du jour s'affiche plus vite.
          {
            path: 'historique',
            lazy: async () => ({
              Component: (await import('@/features/history/HistoryPage')).HistoryPage,
            }),
          },
          {
            path: 'q/:date',
            lazy: async () => ({
              Component: (await import('@/features/history/PastQuestionPage')).PastQuestionPage,
            }),
          },
          {
            path: 'creer',
            lazy: async () => ({
              Component: (await import('@/features/create/CreatePage')).CreatePage,
            }),
          },
          {
            path: 'reglages',
            lazy: async () => ({
              Component: (await import('@/features/settings/SettingsPage')).SettingsPage,
            }),
          },
          {
            path: 'membre/:id',
            lazy: async () => ({
              Component: (await import('@/features/stats/MemberPage')).MemberPage,
            }),
          },
          {
            path: 'admin',
            lazy: async () => ({
              Component: (await import('@/features/admin/AdminPage')).AdminPage,
            }),
          },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
]

export const router = createBrowserRouter(routes)
