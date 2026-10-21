import { Navigate } from 'react-router';
import type { ReactNode } from 'react';
import { useAuth } from '../../features/auth/hooks';
import { homePathForRoles } from '../../features/auth/roles';
import { AuthLoading } from './AuthLoading';

export interface RequireGuestProps {
  readonly children: ReactNode;
}

/**
 * Guest-only gate for the login page. Authenticated users are redirected to
 * their role home; the bootstrap state renders a loader instead of flashing.
 */
export function RequireGuest({ children }: RequireGuestProps) {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return <AuthLoading />;
  }

  if (user) {
    return <Navigate to={homePathForRoles(user.roles)} replace />;
  }

  return <>{children}</>;
}
