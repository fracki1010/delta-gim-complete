import { describe, expect, it } from 'vitest';
import { FAST_INTERVAL_MS, LIVE_INTERVAL_MS, SLOW_INTERVAL_MS } from '../src/lib/live';
import { createQueryClient } from '../src/lib/query-client';

describe('query client live defaults', () => {
  it('refetches on window focus and reconnect while keeping staleTime', () => {
    const queries = createQueryClient().getDefaultOptions().queries;

    expect(queries?.refetchOnWindowFocus).toBe(true);
    expect(queries?.refetchOnReconnect).toBe(true);
    // Focus refetches only apply to stale data, so this still guards recent reads.
    expect(queries?.staleTime).toBe(30_000);
  });

  it('uses documented polling cadences', () => {
    expect(LIVE_INTERVAL_MS).toBe(15_000);
    expect(FAST_INTERVAL_MS).toBe(30_000);
    expect(SLOW_INTERVAL_MS).toBe(60_000);
  });
});
