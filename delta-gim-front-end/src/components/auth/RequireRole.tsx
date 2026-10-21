import { Navigate, useLocation } from 'react-router';
import type { ReactNode } from 'react';
import { useAuth } from '../../features/auth/hooks';
import { hasAnyRole } from '../../features/auth/roles';
import type { Role } from '../../features/auth/types';
import { AuthLoading } from './AuthLoading';

export interface RequireRoleProps {
  readonly allow: readonly Role[];
  readonly children: ReactNode;
  /** Optional fallback; when omitted an authorized-role mismatch redirects to `/`. */
  readonly fallback?: ReactNode;
}

/**
 * Route-level role gate. Defers while the session loads, sends guests to the
 * login page, and treats `super_admin` as satisfying any tenant role gate.
 */
export function RequireRole({ allow, children, fallback }: RequireRoleProps) {
  const { roles, isLoading, isAuthenticated } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <AuthLoading />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (hasAnyRole(roles, allow)) {
    return <>{children}</>;
  }

  if (fallback) {
    return <>{fallback}</>;
  }

  return <Navigate to="/" replace state={{ from: location.pathname }} />;
}
