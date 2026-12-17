import { Schema, model, type Types } from 'mongoose';

/** Marks that a booking already received its class reminder. */
export interface ReminderLog {
  tenantId: Types.ObjectId;
  bookingId: Types.ObjectId;
  sentAt: Date;
}

const reminderLogSchema = new Schema<ReminderLog>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  bookingId: { type: Schema.Types.ObjectId, ref: 'Booking', required: true },
  sentAt: { type: Date, required: true, default: Date.now },
});

// The unique key is what makes the reminder worker idempotent across passes.
reminderLogSchema.index({ tenantId: 1, bookingId: 1 }, { unique: true });

export const ReminderLogModel = model<ReminderLog>('ReminderLog', reminderLogSchema);
