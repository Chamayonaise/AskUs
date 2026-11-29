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
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
]

export const router = createBrowserRouter(routes)
