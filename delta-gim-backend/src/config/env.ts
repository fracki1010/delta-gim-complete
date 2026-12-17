import 'dotenv/config';

import { z } from 'zod';

import { logger } from '../lib/logger.js';

/** Minimum length for every HMAC secret (HS256 keys and the CSRF key). */
export const MIN_SECRET_LENGTH = 32;

/** Duration accepted by the token TTL keys, e.g. `15m`, `7d`, `30s`, `500ms`. */
const DURATION_PATTERN = /^\d+(ms|s|m|h|d)$/;

const secret = z
  .string()
  .min(MIN_SECRET_LENGTH, `must be at least ${MIN_SECRET_LENGTH} characters`);

/**
 * Base path for every feature router. Empty string and `/` normalize to an
 * empty prefix; anything else must be absolute with no trailing slash.
 */
const apiBasePath = z
  .string()
  .trim()
  .default('/api')
  .transform((value, ctx) => {
    if (value === '' || value === '/') return '';
    if (!value.startsWith('/') || value.endsWith('/') || /[?#]/.test(value)) {
      ctx.addIssue({
        code: 'custom',
        message: 'must start with "/", have no trailing slash, and contain no query or hash',
      });
      return z.NEVER;
    }
    return value;
  });

/**
 * Environment contract. Every key is required: a missing or mistyped value must
 * stop the process before the server listens.
 */
export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']),
    PORT: z.coerce.number().int().positive(),
    MONGODB_URI: z.string().min(1),
    // Comma-separated allowlist of browser origins allowed to call the API.
    // Kept as a string for backward compatibility; `allowedOrigins()` parses it.
    CORS_ORIGIN: z.string().min(1),

    // Prefix shared by every feature router; probes stay at the server root.
    API_BASE_PATH: apiBasePath,

    // Google Identity Services. Only the public client id is used server-side.
    GOOGLE_CLIENT_ID: z.string().min(1),

    // Session signing secrets (never logged, never committed).
    JWT_ACCESS_SECRET: secret,
    JWT_REFRESH_SECRET: secret,
    CSRF_SECRET: secret,

    // 32-byte AES-256 key, base64-encoded, for health data at rest.
    // Generate with `openssl rand -base64 32`. Losing it makes stored data unreadable.
    HEALTH_DATA_KEY: z.string().refine((value) => Buffer.from(value, 'base64').length === 32, {
      message: 'must be a base64-encoded 32-byte key',
    }),

    // Token lifetimes, parsed by `parseDuration` at composition time.
    ACCESS_TOKEN_TTL: z.string().regex(DURATION_PATTERN, 'must look like 15m, 7d, 30s'),
    REFRESH_TOKEN_TTL: z.string().regex(DURATION_PATTERN, 'must look like 15m, 7d, 30s'),

    // Cookies are Secure everywhere except local development over http.
    COOKIE_SECURE: z.enum(['true', 'false']).transform((value) => value === 'true'),
    COOKIE_DOMAIN: z.string().min(1).optional(),

    // Bootstrap super admins: comma-separated, case-insensitive emails.
    SUPER_ADMIN_EMAILS: z.string().transform((value) =>
      value
        .split(',')
        .map((email) => email.trim().toLowerCase())
        .filter((email) => email.length > 0),
    ),
    SUPER_ADMIN_DEFAULT_TENANT_ID: z.string().min(1).optional(),

    // Anyone signing in with Google joins the default tenant as a member.
    // Set to "false" to keep unknown identities pending until they are invited.
    ALLOW_SELF_REGISTRATION: z
      .enum(['true', 'false'])
      .default('true')
      .transform((value) => value === 'true'),

    // Tenant self-registered members join. Falls back to
    // `SUPER_ADMIN_DEFAULT_TENANT_ID` when absent.
    DEFAULT_TENANT_ID: z.string().min(1).optional(),

    // Trust the reverse proxy's `X-Forwarded-For` so `req.ip` is the real
    // client. Keep it off when the process is directly exposed.
    TRUST_PROXY: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),

    // Web Push (VAPID). All three are optional: without the key pair, push is
    // disabled and the API reports `publicKey: null`. Never commit real values.
    VAPID_PUBLIC_KEY: z.string().min(1).optional(),
    VAPID_PRIVATE_KEY: z.string().min(1).optional(),
    VAPID_SUBJECT: z.string().min(1).optional(),

    // Rate limiting. When absent, it is on everywhere except tests.
    RATE_LIMIT_ENABLED: z
      .enum(['true', 'false'])
      .optional()
      .transform((value) => (value === undefined ? undefined : value === 'true')),

    // Unauthenticated auth routes (google/refresh/logout) per client IP.
    AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(20),
    AUTH_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),

    // Scanned QR lookups per client IP.
    QR_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(30),
    QR_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
  })
  // Well-typed but insecure production configurations must fail fast.
  .superRefine((value, ctx) => {
    if (value.NODE_ENV !== 'production') return;

    if (value.COOKIE_SECURE !== true) {
      ctx.addIssue({
        code: 'custom',
        path: ['COOKIE_SECURE'],
        message: 'must be "true" in production',
      });
    }

    if (value.CORS_ORIGIN.includes('*')) {
      ctx.addIssue({
        code: 'custom',
        path: ['CORS_ORIGIN'],
        message: 'must be a concrete origin in production, not a wildcard',
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

/** Raised when required environment variables are missing or invalid. */
export class EnvValidationError extends Error {
  readonly issues: string[];

  constructor(issues: string[]) {
    super(
      `Invalid environment configuration:\n${issues.map((issue) => `  - ${issue}`).join('\n')}`,
    );
    this.name = 'EnvValidationError';
    this.issues = issues;
  }
}

function describeIssues(error: z.ZodError): string[] {
  return error.issues.map((issue) => {
    const key = issue.path.length > 0 ? issue.path.join('.') : '(root)';
    return `${key}: ${issue.message}`;
  });
}

/**
 * Parse and validate an environment source into a typed config.
 * Throws `EnvValidationError` naming every offending key; no side effects.
 */
export function parseEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    throw new EnvValidationError(describeIssues(result.error));
  }
  return result.data;
}

/**
 * Fail-fast loader used at boot. On invalid config it logs the offending keys
 * and exits non-zero before the server listens.
 */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  try {
    return parseEnv(source);
  } catch (error) {
    if (error instanceof EnvValidationError) {
      logger.error({ issues: error.issues }, 'Environment validation failed');
    } else {
      logger.error({ err: error }, 'Failed to load environment');
    }
    process.exit(1);
    throw error; // Unreachable when process.exit runs; keeps the return type honest.
  }
}

/** Validated, typed config. Importing this module validates the environment. */
export const env: Env = loadEnv();

/**
 * Split the comma-separated `CORS_ORIGIN` value into a trimmed allowlist,
 * dropping empty entries so trailing commas never create a blank origin.
 */
export function parseAllowedOrigins(value: string): string[] {
  return value
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
}

/** Browser origins allowed to call the API, parsed from `env.CORS_ORIGIN`. */
export function allowedOrigins(): string[] {
  return parseAllowedOrigins(env.CORS_ORIGIN);
}
