import { describe, expect, it } from 'vitest';

import {
  COOKIE_NAMES,
  accessCookieOptions,
  createCookieOptions,
  csrfCookieOptions,
  refreshCookieOptions,
} from '../../src/auth/cookies.js';

const config = {
  secure: true,
  domain: 'example.com',
  accessTtlMs: 900_000,
  refreshTtlMs: 604_800_000,
};

describe('cookie options', () => {
  it('exposes the agreed cookie names', () => {
    expect(COOKIE_NAMES).toEqual({
      access: 'dg_access',
      refresh: 'dg_refresh',
      csrf: 'csrf_token',
    });
  });

  it('sets httpOnly session cookies with Lax, Secure, root path, and the configured domain', () => {
    expect(accessCookieOptions(config)).toEqual({
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
      maxAge: config.accessTtlMs,
      domain: 'example.com',
    });

    expect(refreshCookieOptions(config)).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
      maxAge: config.refreshTtlMs,
      domain: 'example.com',
    });
  });

  it('makes the CSRF cookie readable by the browser', () => {
    expect(csrfCookieOptions(config)).toMatchObject({
      httpOnly: false,
      secure: true,
      sameSite: 'lax',
      maxAge: config.refreshTtlMs,
    });
  });

  it('omits the domain when it is not configured', () => {
    const options = accessCookieOptions({ ...config, domain: undefined });

    expect(options).not.toHaveProperty('domain');
  });

  it('honours the secure flag for local development', () => {
    expect(createCookieOptions({ secure: false, maxAgeMs: 1, httpOnly: true })).toMatchObject({
      secure: false,
      httpOnly: true,
    });
  });
});
