import { randomBytes } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { decryptField, encryptField, parseFieldKey } from '../../src/lib/field-crypto.js';

const KEY = randomBytes(32);
const OTHER_KEY = randomBytes(32);

describe('field encryption', () => {
  it('round-trips a plaintext', () => {
    const ciphertext = encryptField('asma, alergia a la penicilina', KEY);

    expect(decryptField(ciphertext, KEY)).toBe('asma, alergia a la penicilina');
  });

  it('never stores the plaintext and uses a fresh IV per write', () => {
    const first = encryptField('diabetes', KEY);
    const second = encryptField('diabetes', KEY);

    expect(first).not.toContain('diabetes');
    expect(first).not.toBe(second);
  });

  it('rejects a ciphertext opened with another key', () => {
    const ciphertext = encryptField('cardiaco', KEY);

    expect(() => decryptField(ciphertext, OTHER_KEY)).toThrow();
  });

  it('rejects a tampered ciphertext', () => {
    const [version, iv, tag, data] = encryptField('cardiaco', KEY).split(':');
    const flipped = Buffer.from(data!, 'base64');
    flipped[0] = flipped[0]! ^ 0xff;
    const tampered = [version, iv, tag, flipped.toString('base64')].join(':');

    expect(() => decryptField(tampered, KEY)).toThrow();
  });

  it('rejects an unknown format', () => {
    expect(() => decryptField('plain text', KEY)).toThrow('unrecognised');
  });

  it('parses a base64 key of exactly 32 bytes only', () => {
    expect(parseFieldKey(KEY.toString('base64'))).toEqual(KEY);
    expect(() => parseFieldKey(randomBytes(16).toString('base64'))).toThrow('32 bytes');
  });
});
