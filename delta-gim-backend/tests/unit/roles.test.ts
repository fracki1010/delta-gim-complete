import { describe, expect, it } from 'vitest';

import { ROLES, ROLE_RANK, highestRole, isRole } from '../../src/auth/roles.js';

describe('role precedence', () => {
  it('orders member < reception < coach < admin < super_admin', () => {
    expect(ROLES).toEqual(['member', 'reception', 'coach', 'admin', 'super_admin']);
    expect(ROLE_RANK.member).toBeLessThan(ROLE_RANK.reception);
    expect(ROLE_RANK.reception).toBeLessThan(ROLE_RANK.coach);
    expect(ROLE_RANK.coach).toBeLessThan(ROLE_RANK.admin);
    expect(ROLE_RANK.admin).toBeLessThan(ROLE_RANK.super_admin);
  });

  it('returns the most privileged role regardless of input order', () => {
    expect(highestRole(['member', 'admin', 'coach'])).toBe('admin');
    expect(highestRole(['super_admin', 'member'])).toBe('super_admin');
    expect(highestRole(['coach', 'reception'])).toBe('coach');
  });

  it('returns null for an empty role list', () => {
    expect(highestRole([])).toBeNull();
  });

  it('ignores duplicates', () => {
    expect(highestRole(['coach', 'coach', 'member'])).toBe('coach');
  });

  it('narrows known roles only', () => {
    expect(isRole('super_admin')).toBe(true);
    expect(isRole('owner')).toBe(false);
    expect(isRole(undefined)).toBe(false);
  });
});
