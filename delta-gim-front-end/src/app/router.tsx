import { Suspense, lazy } from 'react';
import type { ReactNode } from 'react';
import { Navigate, createBrowserRouter } from 'react-router';
import { initAnalytics, trackPageView } from '../lib/analytics';
import type { RouteObject } from 'react-router';
import { AuthLoading } from '../components/auth/AuthLoading';
import { RequireAuth } from '../components/auth/RequireAuth';
import { RequireGuest } from '../components/auth/RequireGuest';
import { RequireRole } from '../components/auth/RequireRole';
import { PlaceholderPage } from '../components/ui/PlaceholderPage';
import { useAuth } from '../features/auth/hooks';
import type { Role } from '../features/auth/types';
import { staffHomeForRoles } from '../features/staff/nav';
import { PublicLayout } from '../layouts/PublicLayout';
import { RootLayout } from '../layouts/RootLayout';
import { RouteErrorBoundary } from './ErrorBoundary';

// Route modules are loaded on demand. Guards stay eager so an unauthorized
// visitor redirects before any route chunk is fetched.
const LoginPage = lazy(() =>
  import('../features/auth/pages/LoginPage').then((module) => ({ default: module.LoginPage })),
);
const HealthPage = lazy(() =>
  import('../features/health/pages/HealthPage').then((module) => ({ default: module.HealthPage })),
);
const BookingPage = lazy(() =>
  import('../features/booking/pages/BookingPage').then((module) => ({
    default: module.BookingPage,
  })),
);
const MisClasesPage = lazy(() =>
  import('../features/my-classes/pages/MisClasesPage').then((module) => ({
    default: module.MisClasesPage,
  })),
);
const SessionDetailPage = lazy(() =>
  import('../features/my-classes/pages/SessionDetailPage').then((module) => ({
    default: module.SessionDetailPage,
  })),
);
const ActivityDetailPage = lazy(() =>
  import('../features/activities/pages/ActivityDetailPage').then((module) => ({
    default: module.ActivityDetailPage,
  })),
);
const CoachPage = lazy(() =>
  import('../features/coach/pages/CoachPage').then((module) => ({ default: module.CoachPage })),
);
const HelpPage = lazy(() =>
  import('../features/help/pages/HelpPage').then((module) => ({ default: module.HelpPage })),
);
const ProfilePage = lazy(() =>
  import('../features/profile/pages/ProfilePage').then((module) => ({
    default: module.ProfilePage,
  })),
);
const MemberLayout = lazy(() =>
  import('../layouts/MemberLayout').then((module) => ({ default: module.MemberLayout })),
);
const StaffLayout = lazy(() =>
  import('../layouts/StaffLayout').then((module) => ({ default: module.StaffLayout })),
);
const ActivitiesPage = lazy(() =>
  import('../features/staff/pages/ActivitiesPage').then((module) => ({
    default: module.ActivitiesPage,
  })),
);
const ClientsPage = lazy(() =>
  import('../features/staff/pages/ClientsPage').then((module) => ({ default: module.ClientsPage })),
);
const MemberDetailPage = lazy(() =>
  import('../features/staff/pages/MemberDetailPage').then((module) => ({
    default: module.MemberDetailPage,
  })),
);
const CashPage = lazy(() =>
  import('../features/staff/pages/CashPage').then((module) => ({ default: module.CashPage })),
);
const SchedulePage = lazy(() =>
  import('../features/staff/pages/SchedulePage').then((module) => ({
    default: module.SchedulePage,
  })),
);
const RecurrencesPage = lazy(() =>
  import('../features/staff/pages/RecurrencesPage').then((module) => ({
    default: module.RecurrencesPage,
  })),
);
const CancelledSessionsPage = lazy(() =>
  import('../features/staff/pages/CancelledSessionsPage').then((module) => ({
    default: module.CancelledSessionsPage,
  })),
);
const MySessionsPage = lazy(() =>
  import('../features/staff/pages/MySessionsPage').then((module) => ({
    default: module.MySessionsPage,
  })),
);
const TeamPage = lazy(() =>
  import('../features/staff/pages/TeamPage').then((module) => ({ default: module.TeamPage })),
);
const AnalyticsPage = lazy(() =>
  import('../features/staff/pages/AnalyticsPage').then((module) => ({
    default: module.AnalyticsPage,
  })),
);
const SettingsIndexPage = lazy(() =>
  import('../features/staff/pages/SettingsIndexPage').then((module) => ({
    default: module.SettingsIndexPage,
  })),
);
const SettingsSectionRoute = lazy(() =>
  import('../features/staff/pages/SettingsPage').then((module) => ({
    default: module.SettingsSectionRoute,
  })),
);

/** `/staff` has no overview page: send the actor to their first destination. */
function StaffHomeRedirect() {
  const { roles } = useAuth();
  return <Navigate to={staffHomeForRoles(roles)} replace />;
}

/** Per-destination staff gate; a forbidden URL falls back to the actor's home. */
function StaffRoute({
  allow,
  children,
}: {
  readonly allow: readonly Role[];
  readonly children: ReactNode;
}) {
  return (
    <RequireRole allow={allow} fallback={<Navigate to="/staff" replace />}>
      <DeferredRoute>{children}</DeferredRoute>
    </RequireRole>
  );
}

/** Suspense boundary for a lazy route element; never flashes a redirect. */
function DeferredRoute({ children }: { readonly children: ReactNode }) {
  return <Suspense fallback={<AuthLoading />}>{children}</Suspense>;
}

/** Route table, exported so tests can mount it with a memory router. */
export const routes: RouteObject[] = [
  {
    path: '/',
    element: <RootLayout />,
    // A route render error falls back to the recovery screen, not a blank page.
    errorElement: <RouteErrorBoundary />,
    children: [
      {
        element: <PublicLayout />,
        children: [
          {
            index: true,
            element: <Navigate to="/login" replace />,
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
            path: 'mis-clases/:sessionId',
            element: (
              <DeferredRoute>
                <SessionDetailPage />
              </DeferredRoute>
            ),
          },
          {
            path: 'actividades/:activityId',
            element: (
              <DeferredRoute>
                <ActivityDetailPage />
              </DeferredRoute>
            ),
          },
          {
            path: 'coach',
            element: (
              <DeferredRoute>
                <CoachPage />
              </DeferredRoute>
            ),
          },
          {
            path: 'ayuda',
            element: (
              <DeferredRoute>
                <HelpPage />
              </DeferredRoute>
            ),
          },
          {
            path: 'perfil',
            element: (
              <DeferredRoute>
                <ProfilePage />
              </DeferredRoute>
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
            element: <StaffHomeRedirect />,
          },
          {
            // The desk merged into the client directory; keep old links working.
            path: 'desk',
            element: <Navigate to="/staff/passes" replace />,
          },
          {
            path: 'passes',
            element: (
              <StaffRoute allow={['reception', 'admin']}>
                <ClientsPage />
              </StaffRoute>
            ),
          },
          {
            path: 'passes/:userId',
            element: (
              <StaffRoute allow={['reception', 'coach', 'admin']}>
                <MemberDetailPage />
              </StaffRoute>
            ),
          },
          {
            path: 'schedule',
            element: (
              <StaffRoute allow={['coach', 'admin']}>
                <SchedulePage />
              </StaffRoute>
            ),
          },
          {
            path: 'schedule/recurrences',
            element: (
              <StaffRoute allow={['admin']}>
                <RecurrencesPage />
              </StaffRoute>
            ),
          },
          {
            path: 'schedule/cancelled',
            element: (
              <StaffRoute allow={['admin']}>
                <CancelledSessionsPage />
              </StaffRoute>
            ),
          },
          {
            path: 'my-sessions',
            element: (
              <StaffRoute allow={['coach']}>
                <MySessionsPage />
              </StaffRoute>
            ),
          },
          {
            path: 'activities',
            element: (
              <StaffRoute allow={['admin']}>
                <ActivitiesPage />
              </StaffRoute>
            ),
          },
          {
            path: 'team',
            element: (
              <StaffRoute allow={['admin']}>
                <TeamPage />
              </StaffRoute>
            ),
          },
          {
            path: 'cash',
            element: (
              <StaffRoute allow={['admin']}>
                <CashPage />
              </StaffRoute>
            ),
          },
          {
            path: 'analytics',
            element: (
              <StaffRoute allow={['admin']}>
                <AnalyticsPage />
              </StaffRoute>
            ),
          },
          {
            path: 'settings',
            element: (
              <StaffRoute allow={['admin']}>
                <SettingsIndexPage />
              </StaffRoute>
            ),
          },
          {
            path: 'settings/:section',
            element: (
              <StaffRoute allow={['admin']}>
                <SettingsSectionRoute />
              </StaffRoute>
            ),
          },
        ],
      },
      {
        path: '*',
        element: (
          <PlaceholderPage title="Página no encontrada" description="Esta ruta no existe." />
        ),
      },
    ],
  },
];

export const router = createBrowserRouter(routes);

initAnalytics();
trackPageView(router.state.location.pathname);
// The router notifies on every state change (loading included); a new location
// key marks one navigation, so each route is counted once.
let lastLocationKey = router.state.location.key;
router.subscribe((state) => {
  if (state.location.key !== lastLocationKey) {
    lastLocationKey = state.location.key;
    trackPageView(state.location.pathname);
  }
});
