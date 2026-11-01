import type { ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import type { QueryClient } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../src/features/auth/context';
import type { AuthUser } from '../src/features/auth/types';
import { clearTokens, getAccessToken, setTokens } from '../src/features/auth/token-store';
import { useLiveEvents } from '../src/features/live/useLiveEvents';
import { createQueryClient } from '../src/lib/query-client';
import { queryKeys } from '../src/lib/query-keys';

const user: AuthUser = {
  id: 'user-1',
  email: 'member@example.com',
  displayName: 'Member',
  avatarUrl: null,
  roles: ['member'],
  tenantId: 'tenant-1',
  status: 'active',
};

/** Build an SSE body that emits the frames, then stays open like a real stream. */
function sseStream(frames: readonly string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const frame of frames) {
        controller.enqueue(encoder.encode(frame));
      }
    },
  });
}

function stubFetch(frames: readonly string[]) {
  const spy = vi.fn().mockResolvedValue(
    new Response(sseStream(frames), {
      status: 200,
      headers: { 'content-type': 'text/event-stream' },
    }),
  );
  vi.stubGlobal('fetch', spy);
  return spy;
}

function wrapperFor(client: QueryClient, initialUser: AuthUser | null) {
  return ({ children }: { readonly children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <AuthProvider initialUser={initialUser}>{children}</AuthProvider>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  setTokens({ accessToken: 'access-1', refreshToken: 'refresh-1' });
});

afterEach(() => {
  clearTokens();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('useLiveEvents', () => {
  it('invalidates the query keys named by an SSE frame', async () => {
    const client = createQueryClient();
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const fetchMock = stubFetch(['data: {"topics":["agenda","bookings"]}\n\n']);

    const { unmount } = renderHook(() => useLiveEvents(), {
      wrapper: wrapperFor(client, user),
    });

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/events',
        expect.objectContaining({
          headers: { Authorization: 'Bearer access-1', Accept: 'text/event-stream' },
        }),
      ),
    );

    await waitFor(() => {
      expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.sessions.all() });
      expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.activities.scheduleAll() });
      expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.bookings.all() });
    });
    expect(invalidate).toHaveBeenCalledTimes(3);

    unmount();
  });

  it('refreshes the access token before retrying after a 403', async () => {
    const client = createQueryClient();
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/auth/refresh') {
        return new Response(
          JSON.stringify({ accessToken: 'access-2', refreshToken: 'refresh-2' }),
          {
            status: 200,
            headers: { 'content-type': 'application/json' },
          },
        );
      }

      const headers = (init?.headers ?? {}) as Record<string, string>;
      if (headers.Authorization === 'Bearer access-1') {
        return new Response(null, { status: 403 });
      }

      return new Response(sseStream(['data: {"topics":["passes"]}\n\n']), {
        status: 200,
        headers: { 'content-type': 'text/event-stream' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const { unmount } = renderHook(() => useLiveEvents(), {
      wrapper: wrapperFor(client, user),
    });

    await waitFor(() =>
      expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.passes.all() }),
    );

    expect(fetchMock.mock.calls.some(([url]) => url === '/api/auth/refresh')).toBe(true);
    expect(getAccessToken()).toBe('access-2');

    const streamCalls = fetchMock.mock.calls.filter(([url]) => url === '/api/events');
    expect(streamCalls).toHaveLength(2);
    expect((streamCalls[1]?.[1] as RequestInit).headers).toMatchObject({
      Authorization: 'Bearer access-2',
    });

    unmount();
  });

  it('ignores comment heartbeats and unknown topics', async () => {
    const client = createQueryClient();
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const fetchMock = stubFetch([': ping\n\n', 'data: {"topics":["not-a-topic"]}\n\n']);

    const { unmount } = renderHook(() => useLiveEvents(), {
      wrapper: wrapperFor(client, user),
    });

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(invalidate).not.toHaveBeenCalled();

    unmount();
  });

  it('does not open a stream while unauthenticated', async () => {
    const client = createQueryClient();
    const fetchMock = stubFetch([': ping\n\n']);

    const { unmount } = renderHook(() => useLiveEvents(), {
      wrapper: wrapperFor(client, null),
    });

    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(fetchMock).not.toHaveBeenCalled();

    unmount();
  });

  it('aborts the stream on unmount', async () => {
    const client = createQueryClient();
    const fetchMock = stubFetch([': ping\n\n']);

    const { unmount } = renderHook(() => useLiveEvents(), {
      wrapper: wrapperFor(client, user),
    });

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const signal = init.signal as AbortSignal;
    expect(signal.aborted).toBe(false);

    unmount();

    expect(signal.aborted).toBe(true);
  });
});
