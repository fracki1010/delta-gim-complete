import { Navigate, useLocation } from 'react-router';
import type { ReactNode } from 'react';
import { useAuth } from '../../features/auth/hooks';
import type { Role } from '../../features/auth/types';

export interface RequireRoleProps {
  readonly allow: readonly Role[];
  readonly children: ReactNode;
  /** Optional fallback; when omitted the user is redirected to `/`. */
  readonly fallback?: ReactNode;
}

/**
 * Route-level role gate. Renders its children only when the current session
 * holds at least one of the allowed roles; otherwise it shows the fallback or
 * redirects to the public route.
 */
export function RequireRole({ allow, children, fallback }: RequireRoleProps) {
  const { roles } = useAuth();
  const location = useLocation();
  const isAllowed = roles.some((role) => allow.includes(role));

  if (!isAllowed) {
    if (fallback) {
      return <>{fallback}</>;
    }
    return <Navigate to="/" replace state={{ from: location.pathname }} />;
  }

  return <>{children}</>;
}
