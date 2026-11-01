import type { Types } from 'mongoose';
import { z } from 'zod';

import { isRole, type Role, type UserStatus } from '../../auth/roles.js';
import {
  HEALTH_CONDITIONS,
  type EmergencyContact,
  type HealthCondition,
  type HealthRecord,
} from '../../models/health-record.js';
import { INVITABLE_ROLES } from '../invitations/invitation.schemas.js';

/** Comma-separated roles (`roles=reception,coach`); unknown values are rejected. */
const roleFilter = z
  .string()
  .optional()
  .transform((value, ctx): Role[] | undefined => {
    if (value === undefined) return undefined;

    const entries = value
      .split(',')
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0);
    if (entries.length === 0) return undefined;

    const invalid = entries.filter((entry) => !isRole(entry));
    if (invalid.length > 0) {
      ctx.addIssue({ code: 'custom', message: `roles desconocidos: ${invalid.join(', ')}` });
      return z.NEVER;
    }

    return [...new Set(entries)] as Role[];
  });

/**
 * Directory query. `limit` bounds every page: default 20, hard cap 50 so a
 * lookup or coach picker can never scan the whole tenant. `page` is 1-based and
 * pairs with `limit` to slice the tenant's filtered directory.
 */
export const listUsersQuery = z.object({
  search: z.string().trim().min(1).optional(),
  roles: roleFilter,
  limit: z.coerce.number().int().min(1).max(50).default(20),
  page: z.coerce.number().int().min(1).default(1),
});

export type ListUsersQuery = z.infer<typeof listUsersQuery>;

export const userIdParams = z.object({
  id: z.string().regex(/^[0-9a-fA-F]{24}$/, 'debe ser un ObjectId de Mongo'),
});

/**
 * QR tokens are 24 random bytes rendered as lowercase hex. Rejecting anything
 * else at the edge keeps malformed scans away from the database.
 */
export const qrTokenParams = z.object({
  token: z.string().regex(/^[0-9a-f]{48}$/, 'debe ser un token QR válido'),
});

export type QrTokenParams = z.infer<typeof qrTokenParams>;

/**
 * Admin edit of an existing user. `super_admin` is not part of
 * `INVITABLE_ROLES`, so it can never be granted through this endpoint. `pending`
 * is not settable either: accounts are activated by provisioning or invitations.
 */
export const updateUserBody = z
  .object({
    roles: z
      .array(z.enum(INVITABLE_ROLES))
      .min(1, 'debe incluir al menos un rol')
      .max(INVITABLE_ROLES.length, 'demasiados roles')
      .refine((roles) => new Set(roles).size === roles.length, {
        message: 'no se permiten roles repetidos',
      })
      .optional(),
    status: z.enum(['active', 'disabled']).optional(),
  })
  .refine((value) => value.roles !== undefined || value.status !== undefined, {
    message: 'se requiere roles o estado',
  });

export type UpdateUserBody = z.infer<typeof updateUserBody>;

/**
 * Reception records the medical certificate expiry. `null` clears it; any other
 * value must parse as an ISO date, otherwise the request is a validation error.
 */
export const updateMedicalBody = z.object({
  expiresAt: z
    .string()
    .refine((value) => !Number.isNaN(Date.parse(value)), 'debe ser una fecha válida')
    .nullable(),
});

export type UpdateMedicalBody = z.infer<typeof updateMedicalBody>;

const healthContact = z.object({
  name: z.string().trim().min(1, 'es obligatorio').max(40, 'no puede superar 40 caracteres'),
  relationship: z
    .string()
    .trim()
    .min(1, 'es obligatorio')
    .max(30, 'no puede superar 30 caracteres'),
  phone: z.string().trim().min(1, 'es obligatorio').max(40, 'no puede superar 40 caracteres'),
});

const healthText = z.string().trim().max(500, 'no puede superar 500 caracteres');

/**
 * Structured medical record saved from reception or administration.
 *
 * `declaredBy` and `declaredAt` are set by the server from the verified token,
 * never accepted from the client. `emergencyContact` is required because a
 * record without a person to call in an emergency is useless at the desk.
 */
export const healthRecordBody = z
  .object({
    bloodType: z.string().trim().max(5, 'no puede superar 5 caracteres').optional(),
    insurance: healthText.optional(),
    doctorName: z.string().trim().max(40, 'no puede superar 40 caracteres').optional(),
    conditions: z.array(z.enum(HEALTH_CONDITIONS)).default([]),
    otherCondition: healthText.optional(),
    allergies: healthText.optional(),
    medications: healthText.optional(),
    restrictions: healthText.optional(),
    emergencyContact: healthContact,
    emergencyContact2: healthContact.optional(),
    notes: healthText.optional(),
  })
  .superRefine((value, ctx) => {
    if (value.conditions.includes('other') && !value.otherCondition) {
      ctx.addIssue({
        code: 'custom',
        path: ['otherCondition'],
        message: 'describe la otra condición',
      });
    }
  });

export type HealthRecordBody = z.infer<typeof healthRecordBody>;

/** Minimal identity used to enrich rosters; never carries secrets. */
export interface MemberSummary {
  id: string;
  name: string;
  email: string;
}

/** Medical certificate states derived from its expiry, never stored. */
export type MedicalStatus = 'none' | 'valid' | 'expired';

export interface MedicalState {
  status: MedicalStatus;
  expiresAt: string | null;
}

/** Full directory row returned by `GET /users` and `GET /users/:id`. */
export interface UserSummary extends MemberSummary {
  /** Profile picture taken from the Google identity; `null` when missing. */
  avatarUrl: string | null;
  roles: Role[];
  status: UserStatus;
  memberNumber: number | null;
  medical: MedicalState;
}

/** Medical record as returned over HTTP; ids are strings and dates are ISO. */
export interface HealthRecordView {
  bloodType?: string;
  insurance?: string;
  doctorName?: string;
  conditions: HealthCondition[];
  otherCondition?: string;
  allergies?: string;
  medications?: string;
  restrictions?: string;
  emergencyContact: EmergencyContact;
  emergencyContact2?: EmergencyContact;
  notes?: string;
  declaredBy: string | null;
  declaredAt: string | null;
}

/** Derived flag set used to highlight a member without exposing the record. */
export interface HealthSummary {
  alert: boolean;
  conditions: string[];
  allergies: boolean;
  restrictions: boolean;
}

/** Staff-facing member detail: the summary plus the optional medical record. */
export interface UserDetail extends UserSummary {
  healthRecord: HealthRecordView | null;
  healthSummary: HealthSummary;
}

/** One directory page: rows plus the slicing metadata the UI needs. */
export interface UserPage {
  users: UserSummary[];
  page: number;
  limit: number;
  total: number;
}

export interface MemberLike {
  _id: Types.ObjectId;
  name: string;
  email: string;
}

export interface UserLike extends MemberLike {
  avatarUrl?: string | null;
  roles: Role[];
  status: UserStatus;
  memberNumber?: number | null;
  medicalExpiresAt?: Date | null;
  healthRecord?: HealthRecord | null;
}

/** Shape shared by the stored record and any partial projection of it. */
export interface HealthRecordLike {
  conditions?: readonly string[] | null;
  allergies?: string | null;
  restrictions?: string | null;
}

function isoOrNull(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

/** `valid` while the certificate has not expired; `none` without a date. */
export function medicalStatusOf(expiresAt: Date | null | undefined, now: Date): MedicalStatus {
  if (!expiresAt) return 'none';
  return expiresAt.getTime() >= now.getTime() ? 'valid' : 'expired';
}

export function toMemberSummary(user: MemberLike): MemberSummary {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
  };
}

export function toUserSummary(user: UserLike, now: Date = new Date()): UserSummary {
  return {
    ...toMemberSummary(user),
    avatarUrl: user.avatarUrl ?? null,
    roles: user.roles,
    status: user.status,
    memberNumber: user.memberNumber ?? null,
    medical: {
      status: medicalStatusOf(user.medicalExpiresAt, now),
      expiresAt: isoOrNull(user.medicalExpiresAt),
    },
  };
}

/** True when the record carries any condition, allergy, or restriction. */
export function hasMedicalAlert(record: HealthRecordLike | null | undefined): boolean {
  if (!record) return false;
  return (
    (record.conditions?.length ?? 0) > 0 ||
    Boolean(record.allergies?.trim()) ||
    Boolean(record.restrictions?.trim())
  );
}

export function toHealthSummary(record: HealthRecordLike | null | undefined): HealthSummary {
  return {
    alert: hasMedicalAlert(record),
    conditions: record?.conditions ? [...record.conditions] : [],
    allergies: Boolean(record?.allergies?.trim()),
    restrictions: Boolean(record?.restrictions?.trim()),
  };
}

/**
 * Alert-only projection for actors that may not read the record body.
 *
 * Coaches must know a member needs attention, but never which conditions,
 * allergies, or restrictions produced the alert. Keeping the same shape means
 * clients do not need a second contract.
 */
export function toHealthAlertSummary(record: HealthRecordLike | null | undefined): HealthSummary {
  return {
    alert: hasMedicalAlert(record),
    conditions: [],
    allergies: false,
    restrictions: false,
  };
}

export function toHealthRecordView(record: HealthRecord): HealthRecordView {
  return {
    bloodType: record.bloodType,
    insurance: record.insurance,
    doctorName: record.doctorName,
    conditions: [...record.conditions],
    otherCondition: record.otherCondition,
    allergies: record.allergies,
    medications: record.medications,
    restrictions: record.restrictions,
    emergencyContact: record.emergencyContact,
    emergencyContact2: record.emergencyContact2,
    notes: record.notes,
    declaredBy: record.declaredBy ? String(record.declaredBy) : null,
    declaredAt: isoOrNull(record.declaredAt),
  };
}

/**
 * Roles allowed to read the full structured medical record. Coaches are
 * deliberately absent: they only get the derived alert through the roster and
 * the detail summary.
 */
const HEALTH_RECORD_ROLES: ReadonlySet<Role> = new Set(['reception', 'admin', 'super_admin']);

/** True when the actor holds a role allowed to read the full record body. */
export function canReadHealthRecord(roles: readonly Role[]): boolean {
  return roles.some((role) => HEALTH_RECORD_ROLES.has(role));
}

export interface UserDetailOptions {
  /** When false, the record body is redacted and only the alert is exposed. */
  readonly includeHealthRecord?: boolean;
}

export function toUserDetail(
  user: UserLike,
  options: UserDetailOptions = {},
  now: Date = new Date(),
): UserDetail {
  const includeHealthRecord = options.includeHealthRecord ?? true;

  return {
    ...toUserSummary(user, now),
    healthRecord:
      includeHealthRecord && user.healthRecord ? toHealthRecordView(user.healthRecord) : null,
    healthSummary: includeHealthRecord
      ? toHealthSummary(user.healthRecord)
      : toHealthAlertSummary(user.healthRecord),
  };
}
