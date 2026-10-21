import { describe, expect, it, vi } from 'vitest';

import {
  EnvValidationError,
  MIN_SECRET_LENGTH,
  loadEnv,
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
