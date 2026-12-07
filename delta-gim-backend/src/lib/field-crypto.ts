import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

/**
 * Field-level encryption for health data (AES-256-GCM).
 *
 * The key is a 32-byte value, base64-encoded, read from `HEALTH_DATA_KEY`.
 * Ciphertext format: `v1:<iv>:<tag>:<data>`, all base64. A fresh random IV is
 * used for every write, so equal plaintexts never produce equal ciphertexts.
 */
const ALGORITHM = 'aes-256-gcm';
const VERSION = 'v1';
const KEY_BYTES = 32;
const IV_BYTES = 12;

export function parseFieldKey(base64: string): Buffer {
  const key = Buffer.from(base64, 'base64');
  if (key.length !== KEY_BYTES) {
    throw new Error(`field encryption key must decode to ${KEY_BYTES} bytes`);
  }
  return key;
}

export function encryptField(plaintext: string, key: Buffer): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const data = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return [VERSION, iv.toString('base64'), tag.toString('base64'), data.toString('base64')].join(
    ':',
  );
}

/** Throws when the value was tampered with, uses another key, or has an unknown format. */
export function decryptField(ciphertext: string, key: Buffer): string {
  const [version, iv, tag, data, extra] = ciphertext.split(':');
  if (version !== VERSION || !iv || !tag || !data || extra !== undefined) {
    throw new Error('unrecognised encrypted field format');
  }

  const decipher = createDecipheriv(ALGORITHM, key, Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));

  return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString(
    'utf8',
  );
}
