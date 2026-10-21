import { describe, expect, it } from 'vitest';

import { createCsrfToken, verifyCsrfToken } from '../../src/auth/csrf.js';

const secret = 'c'.repeat(32);

describe('CSRF double-submit token', () => {
  it('creates a nonce.hmac token', () => {
    const token = createCsrfToken(secret);
    const [nonce, signature] = token.split('.');

    expect(token.split('.')).toHaveLength(2);
    expect(nonce).toMatch(/^[0-9a-f]{64}$/);
    expect(signature).toMatch(/^[0-9a-f]{64}$/);
  });

  it('verifies a token created with the same secret', () => {
    expect(verifyCsrfToken(createCsrfToken(secret), secret)).toBe(true);
  });

  it('generates a fresh nonce per token', () => {
    expect(createCsrfToken(secret)).not.toBe(createCsrfToken(secret));
  });

  it('rejects a token signed with another secret', () => {
    expect(verifyCsrfToken(createCsrfToken('d'.repeat(32)), secret)).toBe(false);
  });

  it('rejects tampered signatures and nonces', () => {
    const token = createCsrfToken(secret);
    const [nonce, signature] = token.split('.') as [string, string];

    expect(verifyCsrfToken(`${nonce}.${'0'.repeat(signature.length)}`, secret)).toBe(false);
    expect(verifyCsrfToken(`${'0'.repeat(nonce.length)}.${signature}`, secret)).toBe(false);
  });

  it('rejects malformed or missing tokens', () => {
    expect(verifyCsrfToken(undefined, secret)).toBe(false);
    expect(verifyCsrfToken(null, secret)).toBe(false);
    expect(verifyCsrfToken('', secret)).toBe(false);
    expect(verifyCsrfToken('no-dot', secret)).toBe(false);
    expect(verifyCsrfToken('a.b.c', secret)).toBe(false);
    expect(verifyCsrfToken(`${'a'.repeat(64)}.`, secret)).toBe(false);
  });
});
