import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { UserSummary } from '../src/features/users/types';
import { EMPTY_PROFILE } from './utils/userProfile';

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));

vi.mock('../src/lib/api-client', () => ({ apiFetch }));

import {
  getMyQr,
  listUsersPage,
  payMembership,
  resolveUserByQr,
  rotateMyQr,
  updateMedical,
} from '../src/features/users/api';

const user: UserSummary = {
  ...EMPTY_PROFILE,
  id: 'member-1',
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  roles: ['member'],
  status: 'active',
};

describe('users directory api', () => {
  beforeEach(() => {
    apiFetch.mockReset();
  });

  it('sends the page slice and keeps the pagination metadata', async () => {
    apiFetch.mockResolvedValueOnce({ users: [user], page: 2, limit: 10, total: 24 });

    await expect(
      listUsersPage({ search: 'ada', roles: ['member'], limit: 10, page: 2 }),
    ).resolves.toEqual({ users: [user], page: 2, limit: 10, total: 24 });
    expect(apiFetch).toHaveBeenCalledWith('/users?search=ada&roles=member&limit=10&page=2');
  });

  it('falls back when an older envelope omits the pagination metadata', async () => {
    apiFetch.mockResolvedValueOnce({ users: [user] });

    await expect(listUsersPage({ limit: 10 })).resolves.toEqual({
      users: [user],
      page: 1,
      limit: 10,
      total: 1,
    });
  });
});

describe('users membership api', () => {
  beforeEach(() => {
    apiFetch.mockReset();
  });

  it('posts a payment and unwraps the refreshed user', async () => {
    apiFetch.mockResolvedValueOnce({ user });

    await expect(payMembership('member-1')).resolves.toEqual(user);
    expect(apiFetch).toHaveBeenCalledWith('/users/member-1/membership/pay', {
      method: 'POST',
    });
  });

  it('patches a certificate expiry and can clear it', async () => {
    apiFetch.mockResolvedValueOnce({ user });

    await expect(updateMedical('member-1', '2030-12-31T23:59:59.999Z')).resolves.toEqual(user);
    expect(apiFetch).toHaveBeenLastCalledWith('/users/member-1/medical', {
      method: 'PATCH',
      body: JSON.stringify({ expiresAt: '2030-12-31T23:59:59.999Z' }),
    });

    apiFetch.mockResolvedValueOnce({ user });

    await expect(updateMedical('member-1', null)).resolves.toEqual(user);
    expect(apiFetch).toHaveBeenLastCalledWith('/users/member-1/medical', {
      method: 'PATCH',
      body: JSON.stringify({ expiresAt: null }),
    });
  });
});

describe('users QR api', () => {
  beforeEach(() => {
    apiFetch.mockReset();
  });

  it('reads the actor QR token', async () => {
    apiFetch.mockResolvedValueOnce({ qr: { token: 'a'.repeat(48) } });

    await expect(getMyQr()).resolves.toBe('a'.repeat(48));
    expect(apiFetch).toHaveBeenCalledWith('/users/me/qr');
  });

  it('rotates the actor QR token', async () => {
    apiFetch.mockResolvedValueOnce({ qr: { token: 'b'.repeat(48) } });

    await expect(rotateMyQr()).resolves.toBe('b'.repeat(48));
    expect(apiFetch).toHaveBeenCalledWith('/users/me/qr/rotate', { method: 'POST' });
  });

  it('resolves a scanned token to the member summary', async () => {
    apiFetch.mockResolvedValueOnce({ user });

    await expect(resolveUserByQr('a'.repeat(48))).resolves.toEqual(user);
    expect(apiFetch).toHaveBeenCalledWith(`/users/by-qr/${'a'.repeat(48)}`);
  });
});
