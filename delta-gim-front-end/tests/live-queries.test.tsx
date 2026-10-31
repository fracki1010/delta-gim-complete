import type { ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import type { QueryClient } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useSessionRoster } from '../src/features/bookings/hooks';
import { useAgenda } from '../src/features/sessions/hooks';
import { FAST_INTERVAL_MS, LIVE_INTERVAL_MS } from '../src/lib/live';
import { createQueryClient } from '../src/lib/query-client';

const { getAgenda, getSessionRoster } = vi.hoisted(() => ({
  getAgenda: vi.fn(),
  getSessionRoster: vi.fn(),
}));

vi.mock('../src/features/sessions/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/features/sessions/api')>();
  return { ...actual, getAgenda };
});

vi.mock('../src/features/bookings/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/features/bookings/api')>();
  return { ...actual, getSessionRoster };
});

function wrapperWith(client: ReturnType<typeof createQueryClient>) {
  return ({ children }: { readonly children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
}

/**
 * The query cache stores the observer options at runtime, but its public type
 * only exposes query-level options. Read the polling fields structurally.
 */
function firstQueryOptions(client: QueryClient) {
  return client.getQueryCache().getAll()[0]?.options as
    { refetchInterval?: unknown; refetchIntervalInBackground?: unknown } | undefined;
}

afterEach(() => {
  vi.clearAllMocks();
});

describe('live polling intervals', () => {
  it('polls the staff agenda on the fast cadence', async () => {
    getAgenda.mockResolvedValue([]);
    const client = createQueryClient();

    renderHook(() => useAgenda('2030-01-07', '2030-01-13'), {
      wrapper: wrapperWith(client),
    });

    const agendaOptions = firstQueryOptions(client);
    expect(agendaOptions?.refetchInterval).toBe(FAST_INTERVAL_MS);
    // Polling pauses in hidden tabs by default; never opt into background polling.
    expect(agendaOptions?.refetchIntervalInBackground).toBeFalsy();
    await waitFor(() => expect(getAgenda).toHaveBeenCalled());
  });

  it('polls the session roster on the live cadence', async () => {
    getSessionRoster.mockResolvedValue([]);
    const client = createQueryClient();

    renderHook(() => useSessionRoster('session-1'), {
      wrapper: wrapperWith(client),
    });

    const rosterOptions = firstQueryOptions(client);
    expect(rosterOptions?.refetchInterval).toBe(LIVE_INTERVAL_MS);
    expect(rosterOptions?.refetchIntervalInBackground).toBeFalsy();
    await waitFor(() => expect(getSessionRoster).toHaveBeenCalledWith('session-1'));
  });
});
