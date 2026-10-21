import { createBrowserRouter } from 'react-router';
import type { RouteObject } from 'react-router';
import { RequireAuth } from '../components/auth/RequireAuth';
import { RequireGuest } from '../components/auth/RequireGuest';
import { RequireRole } from '../components/auth/RequireRole';
import { PlaceholderPage } from '../components/ui/PlaceholderPage';
import { LoginPage } from '../features/auth/pages/LoginPage';
import { HealthPage } from '../features/health/pages/HealthPage';
import { MemberLayout } from '../layouts/MemberLayout';
import { PublicLayout } from '../layouts/PublicLayout';
import { RootLayout } from '../layouts/RootLayout';
import { StaffLayout } from '../layouts/StaffLayout';

/** Route table, exported so tests can mount it with a memory router. */
export const routes: RouteObject[] = [
  {
    path: '/',
    element: <RootLayout />,
    children: [
      {
        element: <PublicLayout />,
        children: [
          {
            index: true,
            element: (
              <PlaceholderPage title="delta-gim" description="Public landing placeholder." />
            ),
          },
          {
            path: 'login',
            element: (
              <RequireGuest>
                <LoginPage />
              </RequireGuest>
            ),
          },
          { path: 'health', element: <HealthPage /> },
        ],
      },
      {
        path: 'member',
        element: (
          <RequireAuth>
            <RequireRole allow={['member']}>
              <MemberLayout />
            </RequireRole>
          </RequireAuth>
        ),
        children: [
          {
            index: true,
            element: <PlaceholderPage title="Member area" description="Member routes land here." />,
          },
        ],
      },
      {
        path: 'staff',
        element: (
          <RequireAuth>
            <RequireRole allow={['reception', 'coach', 'admin']}>
              <StaffLayout />
            </RequireRole>
          </RequireAuth>
        ),
        children: [
          {
            index: true,
            element: <PlaceholderPage title="Staff area" description="Staff routes land here." />,
          },
        ],
      },
      {
        path: '*',
        element: <PlaceholderPage title="Not found" description="This route does not exist." />,
      },
    ],
  },
];

export const router = createBrowserRouter(routes);
