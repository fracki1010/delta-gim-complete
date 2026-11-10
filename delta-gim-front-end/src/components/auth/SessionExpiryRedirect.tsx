import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { markSessionExpired } from '../../features/auth/session-expiry';
import { AUTH_EXPIRED_EVENT } from '../../lib/api-client';

/** Public routes must never be hijacked by a stale session-expiry event. */
function isPublicPath(pathname: string): boolean {
  return pathname === '/' || pathname === '/login' || pathname === '/health';
}

/**
 * Router-aware session-expiry listener.
 *
 * The auth provider owns clearing tokens, actor state, and cached queries; it
 * has no router access. This component lives under the router and turns the
 * `AUTH_EXPIRED_EVENT` into an explicit redirect, so an expired session leaves
 * any authenticated page with an explanation instead of failing inline with a
 * raw 401.
 */
export function SessionExpiryRedirect() {
  const navigate = useNavigate();
  const location = useLocation();
  const pathnameRef = useRef(location.pathname);
  pathnameRef.current = location.pathname;

  useEffect(() => {
    const handleExpired = () => {
      if (isPublicPath(pathnameRef.current)) {
        return;
      }

      // The route guard may also redirect in this commit; the shared flag
      // makes either redirect carry the explanation.
      markSessionExpired();
      // `replace` keeps the expired page out of the history stack.
      navigate('/login?expired=1', { replace: true });
    };

    window.addEventListener(AUTH_EXPIRED_EVENT, handleExpired);
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, handleExpired);
  }, [navigate]);

  return null;
}
