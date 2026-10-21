import { toDateKey } from '../../booking/lib/dates';
import type {
  GenerationInput,
  Session,
  SessionInput,
  SessionUpdateInput,
} from '../../sessions/types';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/** One-off session form. Numeric fields stay strings until submission. */
export interface SessionFormValues {
  activityId: string;
  coachId: string;
  date: string;
  time: string;
  durationMinutes: string;
  capacity: string;
  location: string;
  zone: string;
}

export type SessionFormErrors = Partial<Record<keyof SessionFormValues, string>>;

/** Recurrence form; `exceptions` is a comma-separated list of local dates. */
export interface RecurrenceFormValues {
  activityId: string;
  coachId: string;
  weekdays: number[];
  startTime: string;
  from: string;
  to: string;
  durationMinutes: string;
  capacity: string;
  location: string;
  zone: string;
  timezone: string;
  exceptions: string;
}

export type RecurrenceFormErrors = Partial<Record<keyof RecurrenceFormValues, string>>;

export function browserTimezone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}

/** Seed a create form for the visible week; class time defaults to 09:00. */
export function emptySessionForm(date: string): SessionFormValues {
  return {
    activityId: '',
    coachId: '',
    date,
    time: '09:00',
    durationMinutes: '',
    capacity: '',
    location: '',
    zone: '',
  };
}

function timeInZone(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(iso));
}

/** Seed the edit form from an existing occurrence in its own zone. */
export function toSessionFormValues(session: Session): SessionFormValues {
  const durationMinutes = Math.round(
    (Date.parse(session.endAt) - Date.parse(session.startAt)) / 60_000,
  );

  return {
    activityId: session.activityId,
    coachId: session.coachId ?? '',
    date: toDateKey(session.startAt, session.timezone),
    time: timeInZone(session.startAt, session.timezone),
    durationMinutes: String(durationMinutes),
    capacity: String(session.capacity),
    location: session.location ?? '',
    zone: session.zone ?? '',
  };
}

/** Local date and time inputs become the instant sent to the API. */
export function startAtFromInputs(date: string, time: string): string {
  return new Date(`${date}T${time}:00`).toISOString();
}

function positiveInteger(value: string): number | null {
  if (!value.trim()) return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : null;
}

export function validateSessionForm(
  values: SessionFormValues,
  options: { readonly requireActivity: boolean },
): SessionFormErrors {
  const errors: SessionFormErrors = {};

  if (options.requireActivity && !values.activityId) {
    errors.activityId = 'Choose an activity';
  }
  if (!DATE_PATTERN.test(values.date)) {
    errors.date = 'Choose a date';
  }
  if (!TIME_PATTERN.test(values.time)) {
    errors.time = 'Use HH:mm';
  }
  if (values.durationMinutes.trim() && positiveInteger(values.durationMinutes) === null) {
    errors.durationMinutes = 'Duration must be a whole number of at least 1';
  }
  if (positiveInteger(values.capacity) === null) {
    errors.capacity = 'Capacity must be a whole number of at least 1';
  }

  return errors;
}

function optionalText(value: string): string | undefined {
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

export function toSessionInput(values: SessionFormValues): SessionInput {
  const durationMinutes = positiveInteger(values.durationMinutes);
  const capacity = positiveInteger(values.capacity);
  const location = optionalText(values.location);
  const zone = optionalText(values.zone);

  return {
    activityId: values.activityId,
    startAt: startAtFromInputs(values.date, values.time),
    timezone: browserTimezone(),
    ...(values.coachId ? { coachId: values.coachId } : {}),
    ...(durationMinutes !== null ? { durationMinutes } : {}),
    ...(capacity !== null ? { capacity } : {}),
    ...(location ? { location } : {}),
    ...(zone ? { zone } : {}),
  };
}

/** `null` clears coach, location and zone; absent activity/duration are immutable. */
export function toSessionUpdateInput(values: SessionFormValues): SessionUpdateInput {
  return {
    startAt: startAtFromInputs(values.date, values.time),
    coachId: values.coachId || null,
    capacity: Number(values.capacity),
    timezone: browserTimezone(),
    location: values.location.trim() || null,
    zone: values.zone.trim() || null,
  };
}

export function emptyRecurrenceForm(from: string, to: string): RecurrenceFormValues {
  return {
    activityId: '',
    coachId: '',
    weekdays: [1, 3, 5],
    startTime: '09:00',
    from,
    to,
    durationMinutes: '',
    capacity: '',
    location: '',
    zone: '',
    timezone: browserTimezone(),
    exceptions: '',
  };
}

export function validateRecurrenceForm(values: RecurrenceFormValues): RecurrenceFormErrors {
  const errors: RecurrenceFormErrors = {};

  if (!values.activityId) {
    errors.activityId = 'Choose an activity';
  }
  if (values.weekdays.length === 0) {
    errors.weekdays = 'Pick at least one weekday';
  }
  if (!TIME_PATTERN.test(values.startTime)) {
    errors.startTime = 'Use HH:mm';
  }
  if (!DATE_PATTERN.test(values.from)) {
    errors.from = 'Choose a start date';
  }
  if (!DATE_PATTERN.test(values.to)) {
    errors.to = 'Choose an end date';
  }
  if (DATE_PATTERN.test(values.from) && DATE_PATTERN.test(values.to) && values.to < values.from) {
    errors.to = 'The end date must be on or after the start date';
  }
  if (values.durationMinutes.trim() && positiveInteger(values.durationMinutes) === null) {
    errors.durationMinutes = 'Duration must be a whole number of at least 1';
  }
  if (values.capacity.trim() && positiveInteger(values.capacity) === null) {
    errors.capacity = 'Capacity must be a whole number of at least 1';
  }
  if (!values.timezone.trim()) {
    errors.timezone = 'Timezone is required';
  }

  const exceptions = values.exceptions
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  if (exceptions.some((value) => !DATE_PATTERN.test(value))) {
    errors.exceptions = 'Use comma-separated YYYY-MM-DD dates';
  }

  return errors;
}

export function toGenerationInput(values: RecurrenceFormValues): GenerationInput {
  const durationMinutes = positiveInteger(values.durationMinutes);
  const capacity = positiveInteger(values.capacity);
  const location = optionalText(values.location);
  const zone = optionalText(values.zone);
  const exceptions = values.exceptions
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);

  return {
    activityId: values.activityId,
    weekdays: [...values.weekdays].sort((left, right) => left - right),
    startTime: values.startTime,
    timezone: values.timezone.trim(),
    from: values.from,
    to: values.to,
    ...(values.coachId ? { coachId: values.coachId } : {}),
    ...(durationMinutes !== null ? { durationMinutes } : {}),
    ...(capacity !== null ? { capacity } : {}),
    ...(location ? { location } : {}),
    ...(zone ? { zone } : {}),
    ...(exceptions.length > 0 ? { exceptions } : {}),
  };
}
