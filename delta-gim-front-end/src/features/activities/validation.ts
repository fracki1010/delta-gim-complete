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
}

export type ActivityFormErrors = Partial<Record<keyof ActivityFormValues, string>>;

const COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

export const ACTIVITY_CATEGORIES: readonly ActivityCategory[] = ['cross', 'cycle', 'other'];

export const EMPTY_ACTIVITY_FORM: ActivityFormValues = {
  name: '',
  category: 'cross',
  durationMinutes: '45',
  defaultCapacity: '12',
  color: '#FF6B00',
  location: '',
  zone: '',
  icon: '',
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
  };
}

export function validateActivityForm(values: ActivityFormValues): ActivityFormErrors {
  const errors: ActivityFormErrors = {};

  if (!values.name.trim()) {
    errors.name = 'Name is required';
  }

  if (!ACTIVITY_CATEGORIES.includes(values.category)) {
    errors.category = 'Choose a category';
  }

  const duration = Number(values.durationMinutes);
  if (!Number.isInteger(duration) || duration < 1) {
    errors.durationMinutes = 'Duration must be a whole number of at least 1';
  }

  const capacity = Number(values.defaultCapacity);
  if (!Number.isInteger(capacity) || capacity < 1) {
    errors.defaultCapacity = 'Capacity must be a whole number of at least 1';
  }

  if (values.color.trim() && !COLOR_PATTERN.test(values.color.trim())) {
    errors.color = 'Use a #RRGGBB color';
  }

  return errors;
}

/** Strip blanks so optional fields are omitted from the request body. */
export function toActivityInput(values: ActivityFormValues): ActivityInput {
  const color = values.color.trim();
  const location = values.location.trim();
  const zone = values.zone.trim();
  const icon = values.icon.trim();

  return {
    name: values.name.trim(),
    category: values.category,
    durationMinutes: Number(values.durationMinutes),
    defaultCapacity: Number(values.defaultCapacity),
    ...(color ? { color } : {}),
    ...(location ? { location } : {}),
    ...(zone ? { zone } : {}),
    ...(icon ? { icon } : {}),
  };
}
