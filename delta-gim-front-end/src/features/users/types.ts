import type { Role, UserStatus } from '../auth/types';
import type { InvitableRole } from '../team/types';

/** Identity resolved into staff rosters and waitlists by the backend. */
export interface MemberSummary {
  id: string;
  name: string;
  email: string;
}

/** Medical certificate state derived by the backend from its expiry. */
export type MedicalStatus = 'none' | 'valid' | 'expired';

/** Medical certificate exposed on the directory row. */
export interface MedicalState {
  status: MedicalStatus;
  expiresAt: string | null;
}

/** Directory row returned by the staff-only `GET /users` lookup. */
export interface UserSummary extends MemberSummary {
  /** Profile picture taken from the Google identity; `null` when missing. */
  avatarUrl?: string | null;
  roles: Role[];
  status: UserStatus;
  memberNumber: number | null;
  medical: MedicalState;
}

/** Structured conditions a member can declare; mirrors the backend enum. */
export const HEALTH_CONDITIONS = [
  'cardiac',
  'bloodPressure',
  'diabetes',
  'asthma',
  'epilepsy',
  'recentInjury',
  'backKnee',
  'pregnancy',
  'other',
] as const;

export type HealthCondition = (typeof HEALTH_CONDITIONS)[number];

/** One person to call in an emergency. */
export interface EmergencyContact {
  name: string;
  relationship: string;
  phone: string;
}

/**
 * Optional medical record attached to a member. It complements the certificate
 * (`medicalExpiresAt`): the certificate says whether the member may train,
 * while this record says what staff should know before they do.
 */
export interface HealthRecord {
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

/** Body sent by `PUT /users/:id/health`; server-owned fields are omitted. */
export type SaveHealthRecordInput = Omit<HealthRecord, 'declaredBy' | 'declaredAt'>;

/** Derived flag set used to highlight a member without exposing the record. */
export interface HealthSummary {
  alert: boolean;
  conditions: HealthCondition[];
  allergies: boolean;
  restrictions: boolean;
}

/** The signed-in member's own record plus derived state, read-only. */
export interface MyHealth {
  healthRecord: HealthRecord | null;
  healthSummary: HealthSummary;
  medical: MedicalState;
}

/**
 * Full member profile returned by `GET /users/:id`: the directory row plus the
 * optional medical record and its derived summary.
 */
export interface UserDetail extends UserSummary {
  healthRecord: HealthRecord | null;
  healthSummary: HealthSummary;
}

/** Directory filters. `limit` is capped server-side at 50; `page` is 1-based. */
export interface UserListFilters {
  readonly search?: string;
  readonly roles?: readonly Role[];
  readonly limit?: number;
  readonly page?: number;
}

/** One directory page plus the slicing metadata the list needs. */
export interface UserPage {
  readonly users: UserSummary[];
  readonly page: number;
  readonly limit: number;
  readonly total: number;
}

/** Statuses an admin may set from the directory; `pending` is provisioning-only. */
export type EditableUserStatus = Extract<UserStatus, 'active' | 'disabled'>;

/** Self-service QR identity returned by `GET /users/me/qr`. */
export interface MemberQr {
  readonly token: string;
}

/** Body accepted by `PATCH /users/:id`. At least one field is required. */
export interface UpdateUserInput {
  /** Replacement role set; `super_admin` is never grantable here. */
  roles?: InvitableRole[];
  status?: EditableUserStatus;
}
