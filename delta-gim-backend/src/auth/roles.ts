/**
 * Identity vocabulary shared by tokens, persistence models, and provisioning.
 *
 * Roles are ordered from least to most privileged. `super_admin` is the only
 * role that can satisfy tenant role gates, which the RBAC middleware enforces.
 */
export const ROLES = ['member', 'reception', 'coach', 'admin', 'super_admin'] as const;

export type Role = (typeof ROLES)[number];

/** Numeric precedence used to derive an actor's highest role. */
export const ROLE_RANK: Readonly<Record<Role, number>> = {
  member: 0,
  reception: 1,
  coach: 2,
  admin: 3,
  super_admin: 4,
};

/** Account lifecycle states. Only `active` accounts receive a session. */
export const USER_STATUSES = ['active', 'pending', 'disabled'] as const;

export type UserStatus = (typeof USER_STATUSES)[number];

/** Narrow an untrusted value to a known role. */
export function isRole(value: unknown): value is Role {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value);
}

/**
 * Return the most privileged role in a collection, or `null` when empty.
 * Unknown/duplicate entries are harmless: callers validate roles at the edge.
 */
export function highestRole(roles: readonly Role[]): Role | null {
  let highest: Role | null = null;

  for (const role of roles) {
    if (highest === null || ROLE_RANK[role] > ROLE_RANK[highest]) {
      highest = role;
    }
  }

  return highest;
}
