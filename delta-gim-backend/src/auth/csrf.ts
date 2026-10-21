import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const NONCE_BYTES = 32;

function signNonce(nonce: string, secret: string): string {
  return createHmac('sha256', secret).update(nonce).digest('hex');
}

/**
 * Create a double-submit CSRF token as `nonce.hmac`.
 * The nonce is public; the HMAC binds it to `CSRF_SECRET` so it cannot be forged.
 */
export function createCsrfToken(secret: string): string {
  const nonce = randomBytes(NONCE_BYTES).toString('hex');
  return `${nonce}.${signNonce(nonce, secret)}`;
}

/**
 * Validate a `nonce.hmac` token in constant time.
 * Returns `false` for malformed, tampered, or missing tokens.
 */
export function verifyCsrfToken(token: string | null | undefined, secret: string): boolean {
  if (!token) return false;

  const parts = token.split('.');
  if (parts.length !== 2) return false;

  const [nonce, signature] = parts;
  if (!nonce || !signature) return false;

  const expected = Buffer.from(signNonce(nonce, secret), 'utf8');
  const provided = Buffer.from(signature, 'utf8');

  if (provided.length !== expected.length) return false;

  return timingSafeEqual(provided, expected);
}
