import { CREDIT_KINDS, type CreditKind } from '../passes/types';
import type { Activity, ActivityCategory, ActivityInput } from './types';

/** Raw strings from the form; parsed and validated on submit. */
export interface ActivityFormValues {
  readonly name: string;
  readonly category: ActivityCategory;
  readonly durationMinutes: string;
  readonly defaultCapacity: string;
  readonly color: string;
  readonly location: string;
  readonly zone: string;
  readonly icon: string;
  /** Blank inherits the tenant-wide credits-per-class setting. */
  readonly creditCost: string;
  /** Credit family the activity spends; defaults to `general`. */
  readonly creditKind: CreditKind;
}

export type ActivityFormErrors = Partial<Record<keyof ActivityFormValues, string>>;

const COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

export const ACTIVITY_CATEGORIES: readonly ActivityCategory[] = [
  'cross',
  'cycle',
  'strength',
  'cardio',
  'functional',
  'flexibility',
  'other',
];

export const EMPTY_ACTIVITY_FORM: ActivityFormValues = {
  name: '',
  category: 'cross',
  durationMinutes: '45',
  defaultCapacity: '12',
  color: '#FF6B00',
  location: '',
  zone: '',
  icon: '',
  creditCost: '',
  creditKind: 'general',
};

/** Seed the form from an existing template, keeping optional fields blank. */
export function toActivityFormValues(activity: Activity): ActivityFormValues {
  return {
    name: activity.name,
    category: activity.category,
    durationMinutes: String(activity.durationMinutes),
    defaultCapacity: String(activity.defaultCapacity),
    color: activity.color ?? '',
    location: activity.location ?? '',
    zone: activity.zone ?? '',
    icon: activity.icon ?? '',
    creditCost: activity.creditCost === null ? '' : String(activity.creditCost),
    creditKind: activity.creditKind,
  };
}

export function validateActivityForm(values: ActivityFormValues): ActivityFormErrors {
  const errors: ActivityFormErrors = {};

  if (!values.name.trim()) {
    errors.name = 'El nombre es obligatorio';
  }

  if (!ACTIVITY_CATEGORIES.includes(values.category)) {
    errors.category = 'Elige una categoría';
  }

  if (!CREDIT_KINDS.includes(values.creditKind)) {
    errors.creditKind = 'Elige un tipo de crédito';
  }

  const duration = Number(values.durationMinutes);
  if (!Number.isInteger(duration) || duration < 1) {
    errors.durationMinutes = 'La duración debe ser un número entero de al menos 1';
  }

  const capacity = Number(values.defaultCapacity);
  if (!Number.isInteger(capacity) || capacity < 1) {
    errors.defaultCapacity = 'La capacidad debe ser un número entero de al menos 1';
  }

  if (values.color.trim() && !COLOR_PATTERN.test(values.color.trim())) {
    errors.color = 'Usa un color #RRGGBB';
  }

  if (values.creditCost.trim() !== '') {
    const cost = Number(values.creditCost);
    if (!Number.isInteger(cost) || cost < 1 || cost > 50) {
      errors.creditCost = 'El costo en créditos debe ser un entero entre 1 y 50';
    }
  }

  return errors;
}

/** Strip blanks so optional fields are omitted from the request body. */
export function toActivityInput(values: ActivityFormValues): ActivityInput {
  const color = values.color.trim();
  const location = values.location.trim();
  const zone = values.zone.trim();
  const icon = values.icon.trim();
  const creditCost = values.creditCost.trim();

  return {
    name: values.name.trim(),
    category: values.category,
    durationMinutes: Number(values.durationMinutes),
    defaultCapacity: Number(values.defaultCapacity),
    ...(color ? { color } : {}),
    ...(location ? { location } : {}),
    ...(zone ? { zone } : {}),
    ...(icon ? { icon } : {}),
    // Always explicit: a blank field means "inherit the tenant default".
    creditCost: creditCost === '' ? null : Number(creditCost),
    creditKind: values.creditKind,
  };
}
