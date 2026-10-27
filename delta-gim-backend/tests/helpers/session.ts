import { COOKIE_NAMES } from '../../src/auth/cookies.js';
import { createCsrfToken } from '../../src/auth/csrf.js';
import { highestRole, type Role } from '../../src/auth/roles.js';
import { createTokenService, parseDuration } from '../../src/auth/tokens.js';
import { allowedOrigins, env } from '../../src/config/env.js';

export const ORIGIN = allowedOrigins()[0] ?? 'http://localhost:5173';

export interface TestActor {
  userId: string;
  email: string;
  name: string;
  tenantId: string | null;
  roles: Role[];
}

export interface TestSession {
  actor: TestActor;
  csrf: string;
  cookie: string;
}

/** Same signer the app verifies with, so tests never call the auth endpoints. */
const tokens = createTokenService({
  accessSecret: env.JWT_ACCESS_SECRET,
  refreshSecret: env.JWT_REFRESH_SECRET,
  accessTtlMs: parseDuration(env.ACCESS_TOKEN_TTL),
  refreshTtlMs: parseDuration(env.REFRESH_TOKEN_TTL),
});

/**
 * Build a verified access-token session plus a matching CSRF token.
 *
 * The access cookie is `dg_access` and the readable CSRF cookie is `csrf_token`,
 * so state-changing requests can satisfy the double-submit check without a
 * round-trip through `/auth/google`.
 */
export async function createSession(actor: TestActor): Promise<TestSession> {
  const role = highestRole(actor.roles) ?? 'member';

  const accessToken = await tokens.signAccessToken({
    userId: actor.userId,
    email: actor.email,
    name: actor.name,
    tenantId: actor.tenantId,
    role,
    roles: actor.roles,
    status: 'active',
  });

  const csrf = createCsrfToken(env.CSRF_SECRET);

  return {
    actor,
    csrf,
    cookie: `${COOKIE_NAMES.access}=${accessToken}; ${COOKIE_NAMES.csrf}=${csrf}`,
  };
}

/** Headers for safe reads: only the authenticated session cookie. */
export function readHeaders(session: TestSession): Record<string, string> {
  return { Cookie: session.cookie };
}

/** Headers for state-changing requests: same-origin plus the CSRF echo. */
export function writeHeaders(session: TestSession): Record<string, string> {
  return {
    Origin: ORIGIN,
    Cookie: session.cookie,
    'X-CSRF-Token': session.csrf,
  };
}
