import { describe, expect, it, vi } from 'vitest';

import {
  EnvValidationError,
  MIN_SECRET_LENGTH,
  loadEnv,
  parseAllowedOrigins,
  parseEnv,
} from '../../src/config/env.js';

const validSource = {
  NODE_ENV: 'test',
  PORT: '4000',
  MONGODB_URI: 'mongodb://127.0.0.1:27017/delta-gim-test',
  CORS_ORIGIN: 'http://localhost:5173',
  GOOGLE_CLIENT_ID: 'test-google-client-id.apps.googleusercontent.com',
  JWT_ACCESS_SECRET: 'a'.repeat(MIN_SECRET_LENGTH),
  JWT_REFRESH_SECRET: 'b'.repeat(MIN_SECRET_LENGTH),
  CSRF_SECRET: 'c'.repeat(MIN_SECRET_LENGTH),
  HEALTH_DATA_KEY: Buffer.alloc(32, 1).toString('base64'),
  ACCESS_TOKEN_TTL: '15m',
  REFRESH_TOKEN_TTL: '7d',
  COOKIE_SECURE: 'false',
  SUPER_ADMIN_EMAILS: 'admin@example.com',
} satisfies NodeJS.ProcessEnv;

function without(key: keyof typeof validSource): NodeJS.ProcessEnv {
  const clone: NodeJS.ProcessEnv = { ...validSource };
  delete clone[key];
  return clone;
}

describe('parseEnv', () => {
  it('returns a typed config when required keys are present', () => {
    const env = parseEnv(validSource);

    expect(env.NODE_ENV).toBe('test');
    expect(env.PORT).toBe(4000);
    expect(env.MONGODB_URI).toContain('mongodb://');
    expect(env.CORS_ORIGIN).toBe('http://localhost:5173');
    expect(env.ACCESS_TOKEN_TTL).toBe('15m');
    expect(env.COOKIE_SECURE).toBe(false);
  });

  it('parses the super admin allowlist into normalized emails', () => {
    const env = parseEnv({
      ...validSource,
      SUPER_ADMIN_EMAILS: ' Admin@Example.com , owner@example.com ,, ',
    });

    expect(env.SUPER_ADMIN_EMAILS).toEqual(['admin@example.com', 'owner@example.com']);
  });

  it('coerces COOKIE_SECURE without treating "false" as truthy', () => {
    expect(parseEnv({ ...validSource, COOKIE_SECURE: 'true' }).COOKIE_SECURE).toBe(true);
    expect(parseEnv({ ...validSource, COOKIE_SECURE: 'false' }).COOKIE_SECURE).toBe(false);
  });

  it('keeps optional cookie domain and default tenant when provided', () => {
    const env = parseEnv({
      ...validSource,
      COOKIE_DOMAIN: 'example.com',
      SUPER_ADMIN_DEFAULT_TENANT_ID: 'tenant-1',
    });

    expect(env.COOKIE_DOMAIN).toBe('example.com');
    expect(env.SUPER_ADMIN_DEFAULT_TENANT_ID).toBe('tenant-1');
  });

  it('throws naming the offending key when a required key is missing', () => {
    try {
      parseEnv(without('MONGODB_URI'));
      throw new Error('expected parseEnv to throw');
    } catch (error) {
      expect(error).toBeInstanceOf(EnvValidationError);
      expect((error as EnvValidationError).issues.join('\n')).toContain('MONGODB_URI');
    }
  });

  it('rejects secrets shorter than the minimum length', () => {
    try {
      parseEnv({ ...validSource, JWT_ACCESS_SECRET: 'too-short' });
      throw new Error('expected parseEnv to throw');
    } catch (error) {
      expect(error).toBeInstanceOf(EnvValidationError);
      expect((error as EnvValidationError).issues.join('\n')).toContain('JWT_ACCESS_SECRET');
    }
  });

  it('rejects malformed token lifetimes', () => {
    expect(() => parseEnv({ ...validSource, ACCESS_TOKEN_TTL: '15 minutes' })).toThrowError(
      EnvValidationError,
    );
  });

  it('throws when a key is mistyped', () => {
    expect(() => parseEnv({ ...validSource, PORT: 'not-a-number' })).toThrowError(
      EnvValidationError,
    );
  });
});

describe('self-registration configuration', () => {
  it('defaults ALLOW_SELF_REGISTRATION to true', () => {
    expect(parseEnv(validSource).ALLOW_SELF_REGISTRATION).toBe(true);
  });

  it('parses the boolean flag without treating "false" as truthy', () => {
    expect(
      parseEnv({ ...validSource, ALLOW_SELF_REGISTRATION: 'false' }).ALLOW_SELF_REGISTRATION,
    ).toBe(false);
    expect(
      parseEnv({ ...validSource, ALLOW_SELF_REGISTRATION: 'true' }).ALLOW_SELF_REGISTRATION,
    ).toBe(true);
  });

  it('rejects a non-boolean value naming the key', () => {
    try {
      parseEnv({ ...validSource, ALLOW_SELF_REGISTRATION: 'yes' });
      throw new Error('expected ALLOW_SELF_REGISTRATION to be rejected');
    } catch (error) {
      expect(error).toBeInstanceOf(EnvValidationError);
      expect((error as EnvValidationError).issues.join('\n')).toContain('ALLOW_SELF_REGISTRATION');
    }
  });

  it('keeps the optional default tenant when provided', () => {
    expect(parseEnv({ ...validSource, DEFAULT_TENANT_ID: 'tenant-2' }).DEFAULT_TENANT_ID).toBe(
      'tenant-2',
    );
    expect(parseEnv(validSource).DEFAULT_TENANT_ID).toBeUndefined();
  });
});

describe('rate limit and proxy configuration', () => {
  it('defaults to safe auth and QR windows with trust proxy off', () => {
    const env = parseEnv(validSource);

    expect(env.AUTH_RATE_LIMIT_MAX).toBe(20);
    expect(env.AUTH_RATE_LIMIT_WINDOW_MS).toBe(60_000);
    expect(env.QR_RATE_LIMIT_MAX).toBe(30);
    expect(env.QR_RATE_LIMIT_WINDOW_MS).toBe(60_000);
    expect(env.TRUST_PROXY).toBe(false);
    expect(env.RATE_LIMIT_ENABLED).toBeUndefined();
  });

  it('parses overrides and the explicit enable flag', () => {
    const env = parseEnv({
      ...validSource,
      TRUST_PROXY: 'true',
      RATE_LIMIT_ENABLED: 'true',
      AUTH_RATE_LIMIT_MAX: '5',
      AUTH_RATE_LIMIT_WINDOW_MS: '1000',
      QR_RATE_LIMIT_MAX: '7',
      QR_RATE_LIMIT_WINDOW_MS: '2000',
    });

    expect(env.TRUST_PROXY).toBe(true);
    expect(env.RATE_LIMIT_ENABLED).toBe(true);
    expect(env.AUTH_RATE_LIMIT_MAX).toBe(5);
    expect(env.AUTH_RATE_LIMIT_WINDOW_MS).toBe(1_000);
    expect(env.QR_RATE_LIMIT_MAX).toBe(7);
    expect(env.QR_RATE_LIMIT_WINDOW_MS).toBe(2_000);
  });

  it('rejects non-positive limits naming the key', () => {
    try {
      parseEnv({ ...validSource, AUTH_RATE_LIMIT_MAX: '0' });
      throw new Error('expected AUTH_RATE_LIMIT_MAX to be rejected');
    } catch (error) {
      expect(error).toBeInstanceOf(EnvValidationError);
      expect((error as EnvValidationError).issues.join('\n')).toContain('AUTH_RATE_LIMIT_MAX');
    }
  });
});

describe('parseAllowedOrigins', () => {
  it('splits a comma-separated list, trimming entries and dropping empties', () => {
    expect(parseAllowedOrigins(' https://deltagim.web.app , http://localhost:5173, , ')).toEqual([
      'https://deltagim.web.app',
      'http://localhost:5173',
    ]);
  });

  it('keeps a single origin intact', () => {
    expect(parseAllowedOrigins('http://localhost:5173')).toEqual(['http://localhost:5173']);
  });
});

describe('API_BASE_PATH', () => {
  it('defaults to /api when the key is absent', () => {
    expect(parseEnv(validSource).API_BASE_PATH).toBe('/api');
  });

  it('keeps an absolute prefix without a trailing slash', () => {
    expect(parseEnv({ ...validSource, API_BASE_PATH: '/v1' }).API_BASE_PATH).toBe('/v1');
  });

  it('normalizes the empty string and "/" to an empty prefix', () => {
    expect(parseEnv({ ...validSource, API_BASE_PATH: '' }).API_BASE_PATH).toBe('');
    expect(parseEnv({ ...validSource, API_BASE_PATH: '/' }).API_BASE_PATH).toBe('');
  });

  it('rejects relative, trailing-slash, query, and hash values', () => {
    for (const API_BASE_PATH of ['api', '/api/', '/api?x=1', '/api#frag']) {
      try {
        parseEnv({ ...validSource, API_BASE_PATH });
        throw new Error(`expected ${API_BASE_PATH} to be rejected`);
      } catch (error) {
        expect(error).toBeInstanceOf(EnvValidationError);
        expect((error as EnvValidationError).issues.join('\n')).toContain('API_BASE_PATH');
      }
    }
  });
});

describe('production strictness', () => {
  const productionSource = {
    ...validSource,
    NODE_ENV: 'production',
    CORS_ORIGIN: 'https://delta-gim.web.app',
    COOKIE_SECURE: 'true',
  } satisfies NodeJS.ProcessEnv;

  it('boots with a secure cookie and a concrete origin', () => {
    expect(parseEnv(productionSource).NODE_ENV).toBe('production');
  });

  it('rejects COOKIE_SECURE=false and names the key', () => {
    try {
      parseEnv({ ...productionSource, COOKIE_SECURE: 'false' });
      throw new Error('expected production config to be rejected');
    } catch (error) {
      expect(error).toBeInstanceOf(EnvValidationError);
      expect((error as EnvValidationError).issues.join('\n')).toContain('COOKIE_SECURE');
    }
  });

  it('rejects a wildcard CORS origin and names the key', () => {
    try {
      parseEnv({ ...productionSource, CORS_ORIGIN: '*' });
      throw new Error('expected production config to be rejected');
    } catch (error) {
      expect(error).toBeInstanceOf(EnvValidationError);
      expect((error as EnvValidationError).issues.join('\n')).toContain('CORS_ORIGIN');
    }
  });

  it('does not apply production rules to other environments', () => {
    expect(parseEnv({ ...validSource, COOKIE_SECURE: 'false', CORS_ORIGIN: '*' }).NODE_ENV).toBe(
      'test',
    );
  });
});

describe('loadEnv', () => {
  it('exits non-zero and names the offending key when config is invalid', () => {
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit');
    });

    expect(() => loadEnv(without('PORT'))).toThrow();
    expect(exit).toHaveBeenCalledWith(1);

    exit.mockRestore();
  });

  it('returns config without exiting when valid', () => {
    const exit = vi.spyOn(process, 'exit');

    const env = loadEnv(validSource);

    expect(env.MONGODB_URI).toContain('mongodb://');
    expect(exit).not.toHaveBeenCalled();

    exit.mockRestore();
  });
});
