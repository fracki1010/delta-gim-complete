import { randomBytes } from 'node:crypto';

import type { Types } from 'mongoose';

import { AppError } from '../../errors/app-error.js';
import { UserModel } from '../../models/user.js';

/** Entropy behind every QR token: 24 random bytes render as 48 hex chars. */
export const QR_TOKEN_BYTES = 24;

/** Length of the hex string persisted in `User.qrToken`. */
export const QR_TOKEN_LENGTH = QR_TOKEN_BYTES * 2;

const MAX_GENERATION_ATTEMPTS = 3;

/** Produce a fresh opaque token. Never derived from user data. */
export function generateQrToken(): string {
  return randomBytes(QR_TOKEN_BYTES).toString('hex');
}

/** MongoDB duplicate-key error, raised when two writes race on the unique index. */
function isDuplicateKey(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 11000
  );
}

/**
 * Generate and persist a token for one account.
 *
 * The write either fills an empty `qrToken` (lazy generation) or overwrites it
 * (rotation), depending on the caller. A duplicate-key race on the unique index
 * simply means another request won, so the helper retries with fresh entropy
 * instead of surfacing an internal error.
 */
async function writeQrToken(
  userId: Types.ObjectId,
  filter: Record<string, unknown>,
): Promise<string> {
  for (let attempt = 1; attempt <= MAX_GENERATION_ATTEMPTS; attempt += 1) {
    try {
      const token = generateQrToken();
      const updated = await UserModel.findOneAndUpdate(
        { _id: userId, ...filter },
        { $set: { qrToken: token } },
        { returnDocument: 'after' },
      )
        .select('qrToken')
        .lean();

      if (updated?.qrToken) return updated.qrToken;
      return '';
    } catch (error) {
      if (!isDuplicateKey(error) || attempt === MAX_GENERATION_ATTEMPTS) {
        throw error;
      }
    }
  }

  throw new AppError(500, 'QR_TOKEN_FAILED', 'No se pudo generar el código QR');
}

/**
 * Return the actor's token, generating one only when none exists.
 *
 * The conditional write makes generation idempotent: concurrent reads converge
 * on the first token that lands, and later calls reuse it unchanged.
 */
export async function ensureQrToken(userId: Types.ObjectId): Promise<string> {
  const current = await UserModel.findById(userId).select('qrToken').lean();
  if (!current) {
    throw new AppError(404, 'USER_NOT_FOUND', 'Usuario no encontrado');
  }
  if (current.qrToken) return current.qrToken;

  const created = await writeQrToken(userId, {
    $or: [{ qrToken: { $exists: false } }, { qrToken: null }],
  });
  if (created) return created;

  // Lost the race: another request filled the field first. Reuse its value.
  const raced = await UserModel.findById(userId).select('qrToken').lean();
  if (raced?.qrToken) return raced.qrToken;

  throw new AppError(500, 'QR_TOKEN_FAILED', 'No se pudo generar el código QR');
}

/** Replace the actor's token with a fresh one, invalidating the previous QR. */
export async function replaceQrToken(userId: Types.ObjectId): Promise<string> {
  const token = await writeQrToken(userId, {});
  if (token) return token;

  throw new AppError(404, 'USER_NOT_FOUND', 'Usuario no encontrado');
}
