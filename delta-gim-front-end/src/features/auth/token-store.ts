/**
 * Bearer token storage for cross-origin deployments.
 *
 * The access token lives only in memory: it is short-lived and never touches
 * persistent storage. The refresh token is kept in `localStorage` so a page
 * reload can restore the session without a new Google sign-in.
 *
 * Tradeoff: any script running on the page can read `localStorage`, so a
 * successful XSS would expose the refresh token. This app loads no third-party
 * scripts (only the bundled code and Google Identity Services), which keeps the
 * residual XSS surface acceptable. Revisit this decision before adding any
 * untrusted script or embed.
 */

/** Stable storage key for the persisted refresh token. */
export const REFRESH_TOKEN_STORAGE_KEY = 'dg_refresh';

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

let accessToken: string | null = null;

/** Current in-memory access token, or `null` when signed out. */
export function getAccessToken(): string | null {
  return accessToken;
}

/** Persisted refresh token, or `null` when there is no stored session. */
export function getRefreshToken(): string | null {
  if (typeof localStorage === 'undefined') {
    return null;
  }

  try {
    return localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY);
  } catch {
    // Storage can throw in privacy modes; treat it as a guest session.
    return null;
  }
}

/** Store a freshly issued token pair. */
export function setTokens({ accessToken: nextAccess, refreshToken }: AuthTokens): void {
  accessToken = nextAccess;

  if (typeof localStorage === 'undefined') {
    return;
  }

  try {
    localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, refreshToken);
  } catch {
    // If persistence fails, the in-memory access token still serves this tab.
  }
}

/** Drop both tokens, ending the local session. */
export function clearTokens(): void {
  accessToken = null;

  if (typeof localStorage === 'undefined') {
    return;
  }

  try {
    localStorage.removeItem(REFRESH_TOKEN_STORAGE_KEY);
  } catch {
    // Nothing else to clear when storage is unavailable.
  }
}
