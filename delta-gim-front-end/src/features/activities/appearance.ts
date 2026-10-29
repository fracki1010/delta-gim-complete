import type { ActivityCategory } from './types';

/** Spanish labels for the activity families, keyed by the API value. */
export const ACTIVITY_CATEGORY_LABELS: Record<ActivityCategory, string> = {
  cross: 'Cross',
  cycle: 'Cycle',
  strength: 'Fuerza',
  cardio: 'Cardio',
  functional: 'Funcional',
  flexibility: 'Flexibilidad',
  other: 'Otras',
};

/**
 * Accent per activity family. Reuses the picker swatches so a category chip in
 * the schedule reads with the same color language as the catalog.
 */
export const CATEGORY_COLORS: Record<ActivityCategory, string> = {
  cross: '#FF6B00',
  cycle: '#2196F3',
  strength: '#9C27B0',
  cardio: '#FF3D00',
  functional: '#009688',
  flexibility: '#4CAF50',
  other: '#607D8B',
};

/** Icon used on catalog cards when a template does not pick one. */
export const ACTIVITY_CATEGORY_ICONS: Record<ActivityCategory, string> = {
  cross: 'fitness_center',
  cycle: 'directions_bike',
  strength: 'fitness_center',
  cardio: 'monitor_heart',
  functional: 'bolt',
  flexibility: 'self_improvement',
  other: 'self_improvement',
};

export interface ActivityColorSwatch {
  /** `#RRGGBB` value stored on the activity. */
  readonly value: string;
  /** Accessible, human name for the swatch. */
  readonly label: string;
}

/** Accent palette offered by the visual color picker. */
export const ACTIVITY_COLOR_SWATCHES: readonly ActivityColorSwatch[] = [
  { value: '#FF6B00', label: 'Naranja' },
  { value: '#FF3D00', label: 'Rojo' },
  { value: '#E91E63', label: 'Rosa' },
  { value: '#9C27B0', label: 'Púrpura' },
  { value: '#673AB7', label: 'Violeta' },
  { value: '#3F51B5', label: 'Índigo' },
  { value: '#2196F3', label: 'Azul' },
  { value: '#00BCD4', label: 'Cian' },
  { value: '#009688', label: 'Verde azulado' },
  { value: '#4CAF50', label: 'Verde' },
  { value: '#8BC34A', label: 'Lima' },
  { value: '#FFC107', label: 'Ámbar' },
  { value: '#795548', label: 'Marrón' },
  { value: '#607D8B', label: 'Gris azulado' },
];

export interface ActivityIconOption {
  /** Material Symbols ligature name stored on the activity. */
  readonly name: string;
  /** Spanish hint used as the accessible label. */
  readonly label: string;
}

/** Icon catalog for the visual icon picker. */
export const ACTIVITY_ICONS: readonly ActivityIconOption[] = [
  { name: 'fitness_center', label: 'Pesas' },
  { name: 'sports_gymnastics', label: 'Gimnasia' },
  { name: 'directions_bike', label: 'Bicicleta' },
  { name: 'pool', label: 'Natación' },
  { name: 'self_improvement', label: 'Meditación' },
  { name: 'sports_martial_arts', label: 'Artes marciales' },
  { name: 'sports_mma', label: 'Artes marciales mixtas' },
  { name: 'sports_basketball', label: 'Básquetbol' },
  { name: 'sports_soccer', label: 'Fútbol' },
  { name: 'sports_tennis', label: 'Tenis' },
  { name: 'sports_volleyball', label: 'Voleibol' },
  { name: 'sports_handball', label: 'Balonmano' },
  { name: 'sports_rugby', label: 'Rugby' },
  { name: 'directions_run', label: 'Running' },
  { name: 'hiking', label: 'Senderismo' },
  { name: 'rowing', label: 'Remo' },
  { name: 'kayaking', label: 'Kayak' },
  { name: 'downhill_skiing', label: 'Esquí' },
  { name: 'snowboarding', label: 'Snowboard' },
  { name: 'surfboard', label: 'Surf' },
  { name: 'skating', label: 'Patinaje' },
  { name: 'sports_score', label: 'Competencia' },
  { name: 'timer', label: 'Cronómetro' },
  { name: 'bolt', label: 'Energía' },
  { name: 'local_fire_department', label: 'Calorías' },
  { name: 'favorite', label: 'Favorito' },
  { name: 'monitor_heart', label: 'Cardio' },
  { name: 'accessibility_new', label: 'Movilidad' },
  { name: 'psychology', label: 'Mente' },
  { name: 'spa', label: 'Relax' },
];
