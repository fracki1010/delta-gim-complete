import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  DEFAULT_INITIAL_DELAY_MS,
  createInfiniteMaterializationWorker,
  materializationHorizon,
} from '../../src/modules/sessions/session-materialization.worker.js';

afterEach(() => {
  vi.useRealTimers();
});

describe('infinite materialization worker', () => {
  it('is disabled under test so start/stop never schedule a pass', async () => {
    vi.useFakeTimers();
    const listTenants = vi.fn(async () => ['tenant-a']);
    const worker = createInfiniteMaterializationWorker({ listTenants });

    expect(worker.enabled).toBe(false);

    worker.start();
    await vi.advanceTimersByTimeAsync(DEFAULT_INITIAL_DELAY_MS * 2);
    await worker.stop();

    expect(listTenants).not.toHaveBeenCalled();
  });

  it('runs once after the initial delay and then once per interval', async () => {
    vi.useFakeTimers();
    const listTenants = vi.fn(async () => ['tenant-a', 'tenant-b']);
    const materializeTenant = vi.fn(async () => 3);
    const worker = createInfiniteMaterializationWorker({
      enabled: true,
      initialDelayMs: 10,
      intervalMs: 100,
      listTenants,
      materializeTenant,
      now: () => new Date('2026-05-01T00:00:00.000Z'),
    });

    worker.start();
    await vi.advanceTimersByTimeAsync(10);
    expect(materializeTenant).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(100);
    expect(materializeTenant).toHaveBeenCalledTimes(4);

    await worker.stop();
    await vi.advanceTimersByTimeAsync(200);
    expect(materializeTenant).toHaveBeenCalledTimes(4);
  });

  it('isolates a failing tenant and reports the failure count', async () => {
    const listTenants = vi.fn(async () => ['tenant-a', 'tenant-b']);
    const materializeTenant = vi.fn(async (tenantId: string) => {
      if (tenantId === 'tenant-a') throw new Error('boom');
      return 5;
    });
    const worker = createInfiniteMaterializationWorker({
      enabled: true,
      listTenants,
      materializeTenant,
      now: () => new Date('2026-05-01T00:00:00.000Z'),
    });

    const result = await worker.runOnce();

    expect(result).toEqual({ tenants: 2, created: 5, failed: 1 });
  });

  it('computes a two-month horizon', () => {
    expect(materializationHorizon(new Date('2026-01-15T12:00:00.000Z')).toISOString()).toBe(
      '2026-03-15T12:00:00.000Z',
    );
  });
});
