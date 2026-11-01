import { Schema, type Types } from 'mongoose';

/** Structured conditions a member can declare before training. */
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
 * expiry (`medicalExpiresAt`): the certificate says whether the member may
 * train, while this record says what staff should know before they do.
 */
export interface HealthRecord {
  bloodType?: string;
  /** Obra social / medical coverage. */
  insurance?: string;
  doctorName?: string;
  conditions: HealthCondition[];
  /** Free text required when `other` is part of `conditions`. */
  otherCondition?: string;
  allergies?: string;
  medications?: string;
  restrictions?: string;
  emergencyContact: EmergencyContact;
  emergencyContact2?: EmergencyContact;
  notes?: string;
  /** Staff member who last saved the record. */
  declaredBy?: Types.ObjectId;
  declaredAt?: Date;
}

const emergencyContactSchema = new Schema<EmergencyContact>(
  {
    name: { type: String, required: true, trim: true, maxlength: 40 },
    relationship: { type: String, required: true, trim: true, maxlength: 30 },
    phone: { type: String, required: true, trim: true, maxlength: 40 },
  },
  { _id: false },
);

/**
 * Embedded schema, not a collection: the record only exists as part of its
 * member, so it is written and read with the user document in one query.
 */
export const healthRecordSchema = new Schema<HealthRecord>(
  {
    bloodType: { type: String, trim: true, maxlength: 5 },
    insurance: { type: String, trim: true, maxlength: 500 },
    doctorName: { type: String, trim: true, maxlength: 40 },
    conditions: { type: [String], enum: [...HEALTH_CONDITIONS], default: [] },
    otherCondition: { type: String, trim: true, maxlength: 500 },
    allergies: { type: String, trim: true, maxlength: 500 },
    medications: { type: String, trim: true, maxlength: 500 },
    restrictions: { type: String, trim: true, maxlength: 500 },
    emergencyContact: { type: emergencyContactSchema, required: true },
    emergencyContact2: { type: emergencyContactSchema },
    notes: { type: String, trim: true, maxlength: 500 },
    declaredBy: { type: Schema.Types.ObjectId, ref: 'User' },
    declaredAt: { type: Date },
  },
  { _id: false },
);
