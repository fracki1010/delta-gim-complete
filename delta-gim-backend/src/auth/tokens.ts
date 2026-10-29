import { createHash, randomUUID } from 'node:crypto';

import { errors as joseErrors, SignJWT, jwtVerify, type JWTPayload } from 'jose';
import { z } from 'zod';

import { AppError } from '../errors/app-error.js';
import { ROLES, USER_STATUSES, type Role, type UserStatus } from './roles.js';

export const TOKEN_ISSUER = 'delta-gim';
export const TOKEN_AUDIENCE = 'delta-gim-api';
export const ACCESS_TOKEN_TYPE = 'access';
export const REFRESH_TOKEN_TYPE = 'refresh';

/** Minimum HMAC secret length. Mirrors the fail-fast env contract. */
const MIN_TOKEN_SECRET_LENGTH = 32;

const UNIT_TO_MS = {
  ms: 1,
  s: 1_000,
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
} as const;

const DURATION_PATTERN = /^(\d+)(ms|s|m|h|d)$/;

/**
 * Parse a duration such as `15m`, `7d`, or `500ms` into milliseconds.
 * Throws `RangeError` for an unsupported format.
 */
export function parseDuration(value: string): number {
  const match = DURATION_PATTERN.exec(value.trim());
  const amount = match?.[1];
  const unit = match?.[2] as keyof typeof UNIT_TO_MS | undefined;

  if (amount === undefined || unit === undefined) {
    throw new RangeError(`Invalid duration: ${value}`);
  }

  return Number(amount) * UNIT_TO_MS[unit];
}

/** SHA-256 hex digest used to persist refresh tokens without storing the raw value. */
export function hashToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex');
}

export interface AccessTokenInput {
  userId: string;
  email: string;
  name: string;
  avatarUrl?: string;
  tenantId?: string | null;
  role: Role;
  roles: readonly Role[];
  status: UserStatus;
  memberNumber?: number;
}

export interface RefreshTokenInput {
  userId: string;
  tenantId?: string | null;
  familyId: string;
}

export interface AccessTokenClaims {
  sub: string;
  email: string;
  name: string;
  avatarUrl?: string;
  tenantId: string | null;
  role: Role;
  roles: Role[];
  status: UserStatus;
  memberNumber?: number;
  typ: typeof ACCESS_TOKEN_TYPE;
  jti: string;
  iat: number;
  exp: number;
}

export interface RefreshTokenClaims {
  sub: string;
  tenantId: string | null;
  familyId: string;
  typ: typeof REFRESH_TOKEN_TYPE;
  jti: string;
  iat: number;
  exp: number;
}

const accessClaimsSchema = z.object({
  sub: z.string().min(1),
  email: z.string().min(1),
  name: z.string().min(1),
  avatarUrl: z.string().optional(),
  tenantId: z.string().nullable(),
  role: z.enum(ROLES),
  roles: z.array(z.enum(ROLES)).min(1),
  status: z.enum(USER_STATUSES),
  memberNumber: z.number().int().positive().optional(),
  typ: z.literal(ACCESS_TOKEN_TYPE),
  jti: z.string().min(1),
  iat: z.number().int(),
  exp: z.number().int(),
}) satisfies z.ZodType<AccessTokenClaims>;

const refreshClaimsSchema = z.object({
  sub: z.string().min(1),
  tenantId: z.string().nullable(),
  familyId: z.string().min(1),
  typ: z.literal(REFRESH_TOKEN_TYPE),
  jti: z.string().min(1),
  iat: z.number().int(),
  exp: z.number().int(),
}) satisfies z.ZodType<RefreshTokenClaims>;

export interface TokenServiceConfig {
  accessSecret: string;
  refreshSecret: string;
  accessTtlMs: number;
  refreshTtlMs: number;
  issuer?: string;
  audience?: string;
}

export interface TokenService {
  readonly accessTtlMs: number;
  readonly refreshTtlMs: number;
  signAccessToken(input: AccessTokenInput): Promise<string>;
  signRefreshToken(input: RefreshTokenInput): Promise<string>;
  verifyAccessToken(token: string): Promise<AccessTokenClaims>;
  verifyRefreshToken(token: string): Promise<RefreshTokenClaims>;
}

function assertSecret(value: string, name: string): void {
  if (value.length < MIN_TOKEN_SECRET_LENGTH) {
    throw new Error(`${name} must be at least ${MIN_TOKEN_SECRET_LENGTH} characters`);
  }
}

function expirationFromNow(ttlMs: number): number {
  return Math.floor(Date.now() / 1_000) + Math.floor(ttlMs / 1_000);
}

function mapVerificationError(error: unknown, invalidCode: string, expiredCode: string): AppError {
  if (error instanceof AppError) return error;
  if (error instanceof joseErrors.JWTExpired) {
    return new AppError(401, expiredCode, 'Token expirado');
  }
  return new AppError(401, invalidCode, 'Token no válido');
}

/**
 * Build a stateless HS256 token service. Access tokens carry the full actor
 * profile; refresh tokens carry only the session identity and rotation family.
 */
export function createTokenService(config: TokenServiceConfig): TokenService {
  assertSecret(config.accessSecret, 'JWT_ACCESS_SECRET');
  assertSecret(config.refreshSecret, 'JWT_REFRESH_SECRET');

  const issuer = config.issuer ?? TOKEN_ISSUER;
  const audience = config.audience ?? TOKEN_AUDIENCE;
  const encoder = new TextEncoder();
  const accessKey = encoder.encode(config.accessSecret);
  const refreshKey = encoder.encode(config.refreshSecret);

  async function verifyWithSchema<T>(
    token: string,
    key: Uint8Array,
    schema: z.ZodType<T>,
    invalidCode: string,
    expiredCode: string,
  ): Promise<T> {
    let payload: JWTPayload;

    try {
      ({ payload } = await jwtVerify(token, key, {
        issuer,
        audience,
        algorithms: ['HS256'],
      }));
    } catch (error) {
      throw mapVerificationError(error, invalidCode, expiredCode);
    }

    const parsed = schema.safeParse(payload);
    if (!parsed.success) {
      throw new AppError(401, invalidCode, 'Datos del token no válidos');
    }

    return parsed.data;
  }

  return {
    accessTtlMs: config.accessTtlMs,
    refreshTtlMs: config.refreshTtlMs,

    async signAccessToken(input) {
      return new SignJWT({
        email: input.email,
        name: input.name,
        avatarUrl: input.avatarUrl,
        tenantId: input.tenantId ?? null,
        role: input.role,
        roles: [...input.roles],
        status: input.status,
        ...(input.memberNumber != null ? { memberNumber: input.memberNumber } : {}),
        typ: ACCESS_TOKEN_TYPE,
      })
        .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
        .setIssuer(issuer)
        .setAudience(audience)
        .setSubject(input.userId)
        .setJti(randomUUID())
        .setIssuedAt()
        .setExpirationTime(expirationFromNow(config.accessTtlMs))
        .sign(accessKey);
    },

    async signRefreshToken(input) {
      return new SignJWT({
        tenantId: input.tenantId ?? null,
        familyId: input.familyId,
        typ: REFRESH_TOKEN_TYPE,
      })
        .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
        .setIssuer(issuer)
        .setAudience(audience)
        .setSubject(input.userId)
        .setJti(randomUUID())
        .setIssuedAt()
        .setExpirationTime(expirationFromNow(config.refreshTtlMs))
        .sign(refreshKey);
    },

    verifyAccessToken(token) {
      return verifyWithSchema(token, accessKey, accessClaimsSchema, 'AUTH_INVALID', 'AUTH_EXPIRED');
    },

    verifyRefreshToken(token) {
      return verifyWithSchema(
        token,
        refreshKey,
        refreshClaimsSchema,
        'REFRESH_INVALID',
        'REFRESH_INVALID',
      );
    },
  };
}
