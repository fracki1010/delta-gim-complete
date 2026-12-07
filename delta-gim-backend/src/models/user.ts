import { Schema, model, type Types } from 'mongoose';

import { ROLES, USER_STATUSES, type Role, type UserStatus } from '../auth/roles.js';

/**
 * A person authenticated through Google Identity Services.
 *
 * `googleId` is the identity key (unique, sparse while a record is pending);
 * `email` is unique and stored lowercase. `tenantId` references a `Tenant`
 * document without enforcing existence yet.
 */
export interface User {
  googleId: string;
  email: string;
  emailVerified: boolean;
  name: string;
  givenName?: string;
  familyName?: string;
  avatarUrl?: string;
  tenantId?: Types.ObjectId | null;
  roles: Role[];
  status: UserStatus;
  lastLoginAt?: Date;
  /** When the account last became `disabled`; starts the health-data retention clock. */
  disabledAt?: Date | null;
  /** Sequential member number, scoped to the tenant. */
  memberNumber?: number | null;
  /** Encrypted expiry of the medical certificate. Open with `openMedicalExpiry`. */
  medicalExpiresAt?: string | null;
  /** Encrypted structured medical record. Open with `openHealthRecord`. */
  healthRecord?: string | null;
  /** Opaque, non-guessable token embedded in the member's identity QR. */
  qrToken?: string | null;
}

const userSchema = new Schema<User>(
  {
    googleId: { type: String, required: true, unique: true, sparse: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    emailVerified: { type: Boolean, required: true, default: false },
    name: { type: String, required: true, trim: true },
    givenName: { type: String, trim: true },
    familyName: { type: String, trim: true },
    avatarUrl: { type: String, trim: true },
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', default: null, index: true },
    roles: { type: [String], enum: [...ROLES], default: [] },
    status: { type: String, enum: [...USER_STATUSES], default: 'pending', index: true },
    lastLoginAt: { type: Date },
    disabledAt: { type: Date, default: null },
    memberNumber: { type: Number, min: 1 },
    medicalExpiresAt: { type: String, default: null },
    healthRecord: { type: String, default: null },
    qrToken: { type: String },
  },
  { timestamps: true },
);

// Supports per-tenant role lookups (staff lists, RBAC queries).
userSchema.index({ tenantId: 1, roles: 1 });

// A member number is unique inside a tenant. A compound sparse index would
// still index staff (tenantId is always present) and collide on a null number,
// so only documents that actually carry a numeric number are indexed.
userSchema.index(
  { tenantId: 1, memberNumber: 1 },
  { unique: true, partialFilterExpression: { memberNumber: { $type: 'number' } } },
);

// A QR token identifies exactly one account across every tenant. Staff and
// pending users may not hold one yet, so only documents that actually carry a
// string token are indexed (mirrors the memberNumber partial index).
userSchema.index(
  { qrToken: 1 },
  { unique: true, partialFilterExpression: { qrToken: { $type: 'string' } } },
);

export const UserModel = model<User>('User', userSchema);
