import type { Role, UserStatus } from './types';

/** Role vocabulary ordered from least to most privileged. */
export const ROLE_ORDER: readonly Role[] = ['member', 'reception', 'coach', 'admin', 'super_admin'];

const ROLE_LABELS: Record<Role, string> = {
  member: 'Socio',
  reception: 'Recepción',
  coach: 'Coach',
  admin: 'Administrador',
  super_admin: 'Superadministrador',
};

export function isSuperAdmin(roles: readonly Role[]): boolean {
  return roles.includes('super_admin');
}

/** True when the actor holds at least one allowed role. `super_admin` always passes. */
export function hasAnyRole(roles: readonly Role[], allow: readonly Role[]): boolean {
  return isSuperAdmin(roles) || roles.some((role) => allow.includes(role));
}

/** Highest role according to {@link ROLE_ORDER}, or `null` for an empty set. */
export function highestRole(roles: readonly Role[]): Role | null {
  for (let index = ROLE_ORDER.length - 1; index >= 0; index -= 1) {
    const role = ROLE_ORDER[index];
    if (role && roles.includes(role)) {
      return role;
    }
  }
  return null;
}

/** Role home used after login and for guest-guard redirects. */
export function homePathForRoles(roles: readonly Role[]): string {
  const role = highestRole(roles);
  if (!role) {
    return '/';
  }
  return role === 'member' ? '/member' : '/staff';
}

/** Human-readable label for a role. */
export function roleLabel(role: Role): string {
  return ROLE_LABELS[role];
}

/** Pending accounts are approved out-of-band; they never hold a session. */
export function isPendingStatus(status: UserStatus): boolean {
  return status === 'pending';
}
