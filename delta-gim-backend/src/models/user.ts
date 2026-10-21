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
  },
  { timestamps: true },
);

// Supports per-tenant role lookups (staff lists, RBAC queries).
userSchema.index({ tenantId: 1, roles: 1 });

export const UserModel = model<User>('User', userSchema);
