import { Types } from 'mongoose';

import { env } from '../config/env.js';
import type { HealthRecord } from '../models/health-record.js';
import { decryptField, encryptField, parseFieldKey } from './field-crypto.js';

/**
 * Seal and open member health data. Stored values are ciphertext strings, so
 * every read and write of `healthRecord` or `medicalExpiresAt` goes through
 * these functions. `.lean()` bypasses Mongoose getters, so this is explicit on
 * purpose.
 */
function key(): Buffer {
  return parseFieldKey(env.HEALTH_DATA_KEY);
}

export function sealHealthRecord(record: HealthRecord): string {
  return encryptField(JSON.stringify(record), key());
}

export function openHealthRecord(sealed: string | null | undefined): HealthRecord | null {
  if (!sealed) return null;

  const raw = JSON.parse(decryptField(sealed, key())) as HealthRecord & {
    declaredBy?: string;
    declaredAt?: string;
  };

  return {
    ...raw,
    ...(raw.declaredBy ? { declaredBy: new Types.ObjectId(raw.declaredBy) } : {}),
    ...(raw.declaredAt ? { declaredAt: new Date(raw.declaredAt) } : {}),
  };
}

export function sealMedicalExpiry(expiresAt: Date | null): string | null {
  return expiresAt ? encryptField(expiresAt.toISOString(), key()) : null;
}

export function openMedicalExpiry(sealed: string | null | undefined): Date | null {
  if (!sealed) return null;
  return new Date(decryptField(sealed, key()));
}

/** A lean user document with its health fields opened for in-memory use. */
export type RevealedUser<T> = Omit<T, 'healthRecord' | 'medicalExpiresAt'> & {
  healthRecord: HealthRecord | null;
  medicalExpiresAt: Date | null;
};

/** Open the encrypted health fields of a user document read from the database. */
export function revealUser<
  T extends { healthRecord?: string | null; medicalExpiresAt?: string | null },
>(doc: T): RevealedUser<T> {
  return {
    ...doc,
    healthRecord: openHealthRecord(doc.healthRecord),
    medicalExpiresAt: openMedicalExpiry(doc.medicalExpiresAt),
  };
}
