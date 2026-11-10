import { Navigate, useLocation } from 'react-router';
import type { ReactNode } from 'react';
import { useAuth } from '../../features/auth/hooks';
import { hasSessionExpired } from '../../features/auth/session-expiry';
import { AuthLoading } from './AuthLoading';

export interface RequireAuthProps {
  readonly children: ReactNode;
  /** Where an unauthenticated visitor is sent. Defaults to `/login`. */
  readonly redirectTo?: string;
}

/**
 * Authentication gate. Defers the decision while the session bootstraps so a
 * valid cookie never flashes a redirect, then sends guests to the login page.
 */
export function RequireAuth({ children, redirectTo = '/login' }: RequireAuthProps) {
  const { isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <AuthLoading />;
  }

  if (!isAuthenticated) {
    // If the session just expired, the guard's own redirect must carry the
    // explanation even when it wins the race against the router listener.
    const target = redirectTo === '/login' && hasSessionExpired() ? '/login?expired=1' : redirectTo;

    return (
      <Navigate to={target} replace state={{ from: `${location.pathname}${location.search}` }} />
    );
  }

  return <>{children}</>;
}
