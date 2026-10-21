import { Suspense, lazy } from 'react';
import type { ReactNode } from 'react';
import { createBrowserRouter } from 'react-router';
import type { RouteObject } from 'react-router';
import { AuthLoading } from '../components/auth/AuthLoading';
import { RequireAuth } from '../components/auth/RequireAuth';
import { RequireGuest } from '../components/auth/RequireGuest';
import { RequireRole } from '../components/auth/RequireRole';
import { PlaceholderPage } from '../components/ui/PlaceholderPage';
import { PublicLayout } from '../layouts/PublicLayout';
import { RootLayout } from '../layouts/RootLayout';

// Route modules are loaded on demand. Guards stay eager so an unauthorized
// visitor redirects before any route chunk is fetched.
const LoginPage = lazy(() =>
  import('../features/auth/pages/LoginPage').then((module) => ({ default: module.LoginPage })),
);
const HealthPage = lazy(() =>
  import('../features/health/pages/HealthPage').then((module) => ({ default: module.HealthPage })),
);
const BookingPage = lazy(() =>
  import('../features/booking/pages/BookingPage').then((module) => ({ default: module.BookingPage })),
);
const MisClasesPage = lazy(() =>
  import('../features/my-classes/pages/MisClasesPage').then((module) => ({
    default: module.MisClasesPage,
  })),
);
const MemberLayout = lazy(() =>
  import('../layouts/MemberLayout').then((module) => ({ default: module.MemberLayout })),
);
const StaffLayout = lazy(() =>
  import('../layouts/StaffLayout').then((module) => ({ default: module.StaffLayout })),
);

/** Suspense boundary for a lazy route element; never flashes a redirect. */
function DeferredRoute({ children }: { readonly children: ReactNode }) {
  return <Suspense fallback={<AuthLoading />}>{children}</Suspense>;
}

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
                <DeferredRoute>
                  <LoginPage />
                </DeferredRoute>
              </RequireGuest>
            ),
          },
          {
            path: 'health',
            element: (
              <DeferredRoute>
                <HealthPage />
              </DeferredRoute>
            ),
          },
        ],
      },
      {
        path: 'member',
        element: (
          <RequireAuth>
            <RequireRole allow={['member']}>
              <DeferredRoute>
                <MemberLayout />
              </DeferredRoute>
            </RequireRole>
          </RequireAuth>
        ),
        children: [
          {
            index: true,
            element: (
              <DeferredRoute>
                <BookingPage />
              </DeferredRoute>
            ),
          },
          {
            path: 'mis-clases',
            element: (
              <DeferredRoute>
                <MisClasesPage />
              </DeferredRoute>
            ),
          },
          {
            path: 'coach',
            element: (
              <PlaceholderPage title="Coach" description="Coach tools are coming soon." />
            ),
          },
          {
            path: 'ayuda',
            element: (
              <PlaceholderPage title="Ayuda" description="Support resources are coming soon." />
            ),
          },
        ],
      },
      {
        path: 'staff',
        element: (
          <RequireAuth>
            <RequireRole allow={['reception', 'coach', 'admin']}>
              <DeferredRoute>
                <StaffLayout />
              </DeferredRoute>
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
