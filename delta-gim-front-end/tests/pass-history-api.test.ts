import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CreditMovement } from '../src/features/passes/types';
import { queryKeys } from '../src/lib/query-keys';

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));

vi.mock('../src/lib/api-client', () => ({ apiFetch }));

import { listMyPassHistory, listUserPassHistory } from '../src/features/passes/api';

const grant: CreditMovement = {
  id: 'pass:pass-1',
  type: 'grant',
  at: '2026-02-01T10:00:00.000Z',
  credits: 5,
  expiresAt: '2030-01-01T00:00:00.000Z',
  passId: 'pass-1',
};

describe('pass history api', () => {
  beforeEach(() => {
    apiFetch.mockReset();
  });

  it('requests the member timeline and tolerates a partial envelope', async () => {
    apiFetch.mockResolvedValueOnce({});

    await expect(listMyPassHistory()).resolves.toEqual([]);
    expect(apiFetch).toHaveBeenCalledWith('/passes/me/history');

    apiFetch.mockResolvedValueOnce({ movements: [grant] });

    await expect(listMyPassHistory(2)).resolves.toEqual([grant]);
    expect(apiFetch).toHaveBeenLastCalledWith('/passes/me/history?limit=2');
  });

  it('requests a staff member timeline with the member id', async () => {
    apiFetch.mockResolvedValueOnce({ movements: [grant] });

    await expect(listUserPassHistory('member-1')).resolves.toEqual([grant]);
    expect(apiFetch).toHaveBeenCalledWith('/passes/user/member-1/history');

    apiFetch.mockResolvedValueOnce({ movements: [] });
    await expect(listUserPassHistory('member-1', 10)).resolves.toEqual([]);
    expect(apiFetch).toHaveBeenLastCalledWith('/passes/user/member-1/history?limit=10');
  });

  it('builds stable query keys for both timelines', () => {
    expect(queryKeys.passes.history()).toEqual(['delta-gim', 'passes', 'me', 'history']);
    expect(queryKeys.passes.userHistory('member-1')).toEqual([
      'delta-gim',
      'passes',
      'user',
      'member-1',
      'history',
    ]);
  });
});
