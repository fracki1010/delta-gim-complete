import { hasAnyRole } from '../auth/roles';
import type { Role } from '../auth/types';

/** One entry in the staff drawer. `allow` is a UX filter, never an authorization check. */
export interface StaffDestination {
  readonly path: string;
  readonly label: string;
  readonly subtitle: string;
  readonly icon: string;
  readonly allow: readonly Role[];
}

/** Destinations in drawer order. `super_admin` satisfies every `allow` list. */
export const STAFF_DESTINATIONS: readonly StaffDestination[] = [
  {
    path: '/staff/desk',
    label: 'Recepción',
    subtitle: 'Registra el ingreso de socios y revisa el día',
    icon: 'point_of_sale',
    allow: ['reception', 'admin'],
  },
  {
    path: '/staff/passes',
    label: 'Pases',
    subtitle: 'Créditos y pases de los socios',
    icon: 'confirmation_number',
    allow: ['reception', 'admin'],
  },
  {
    path: '/staff/schedule',
    label: 'Horario',
    subtitle: 'Programación semanal',
    icon: 'calendar_month',
    allow: ['coach', 'admin'],
  },
  {
    path: '/staff/my-sessions',
    label: 'Mis sesiones',
    subtitle: 'Tu agenda como coach',
    icon: 'event_available',
    allow: ['coach'],
  },
  {
    path: '/staff/activities',
    label: 'Actividades',
    subtitle: 'Catálogo de actividades',
    icon: 'category',
    allow: ['admin'],
  },
  {
    path: '/staff/team',
    label: 'Equipo',
    subtitle: 'Personal e invitaciones',
    icon: 'groups',
    allow: ['admin'],
  },
  {
    path: '/staff/cash',
    label: 'Caja',
    subtitle: 'Pagos de cuota del período',
    icon: 'payments',
    allow: ['admin'],
  },
  {
    path: '/staff/analytics',
    label: 'Analítica',
    subtitle: 'Métricas del gimnasio',
    icon: 'insights',
    allow: ['admin'],
  },
  {
    path: '/staff/settings',
    label: 'Ajustes',
    subtitle: 'Contacto y horarios de soporte',
    icon: 'settings',
    allow: ['admin'],
  },
];

/** Destinations the actor may see in the drawer. */
export function staffDestinationsForRoles(roles: readonly Role[]): readonly StaffDestination[] {
  return STAFF_DESTINATIONS.filter((destination) => hasAnyRole(roles, destination.allow));
}

/** The destination matching the current path, used for the app bar subtitle. */
export function resolveStaffDestination(pathname: string): StaffDestination | null {
  return (
    STAFF_DESTINATIONS.find(
      (destination) => pathname === destination.path || pathname.startsWith(`${destination.path}/`),
    ) ?? null
  );
}

/**
 * First destination the actor may access. Admins start on the catalog, coaches
 * on their schedule and reception on the desk; `/staff` never renders an
 * overview page.
 */
export function staffHomeForRoles(roles: readonly Role[]): string {
  if (hasAnyRole(roles, ['admin'])) {
    return '/staff/activities';
  }
  if (hasAnyRole(roles, ['coach'])) {
    return '/staff/schedule';
  }
  if (hasAnyRole(roles, ['reception'])) {
    return '/staff/desk';
  }
  return '/login';
}
