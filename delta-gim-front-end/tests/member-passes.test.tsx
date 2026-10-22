import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BookingPage } from '../src/features/booking/pages/BookingPage';
import type { AuthUser } from '../src/features/auth/types';
import { listMyPasses, listUserPasses } from '../src/features/passes/api';
import type { Pass, PassSummary } from '../src/features/passes/types';
import { queryKeys } from '../src/lib/query-keys';
import { renderWithProviders } from './utils/renderWithProviders';

const WAIT = { timeout: 5_000 } as const;

const member: AuthUser = {
  id: 'member-1',
  email: 'ada@example.com',
  displayName: 'Ada Lovelace',
  avatarUrl: null,
  roles: ['member'],
  tenantId: 'tenant-1',
  status: 'active',
};

function makePass(overrides: Partial<Pass> = {}): Pass {
  return {
    id: 'pass-1',
    tenantId: 'tenant-1',
    userId: 'member-1',
    remaining: 3,
    granted: 5,
    type: 'pack',
    expiresAt: '2030-01-01T00:00:00.000Z',
    grantedBy: 'user-reception',
    active: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeSummary(overrides: Partial<PassSummary> = {}): PassSummary {
  return {
    availableCredits: 3,
    activePasses: 1,
    nextExpiresAt: '2030-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

interface MemberStubOptions {
  readonly passes?: readonly Pass[];
  readonly summary?: PassSummary;
}

/** Member-facing stub: only the queries BookingPage needs answer with data. */
function stubMemberPasses({
  passes = [makePass()],
  summary = makeSummary(),
}: MemberStubOptions = {}) {
  const fetchMock = vi.fn((input: RequestInfo | URL) => {
    const url = new URL(String(input), 'http://localhost');
    const path = url.pathname;

    if (path.endsWith('/passes/me')) {
      return Promise.resolve(json({ passes, summary }));
    }
    if (path.includes('/activities')) return Promise.resolve(json({ activities: [] }));
    if (path.includes('/sessions')) return Promise.resolve(json({ sessions: [] }));
    if (path.includes('/bookings')) return Promise.resolve(json({ bookings: [] }));
    return Promise.resolve(json({}));
  });

  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('member passes pill', () => {
  it('shows the total available credits and opens the pass history', async () => {
    const fetchMock = stubMemberPasses();
    const user = userEvent.setup();

    renderWithProviders(<BookingPage />, { initialUser: member });

    const pill = await screen.findByTestId('passes-pill', {}, WAIT);
    await waitFor(() => expect(pill).toHaveTextContent('3 créditos'));

    expect(fetchMock.mock.calls.some(([input]) => String(input).includes('/passes/me'))).toBe(true);

    await user.click(pill);

    const dialog = await screen.findByRole('dialog', {}, WAIT);
    expect(within(dialog).getByRole('heading', { name: 'Mis pases' })).toBeInTheDocument();
    expect(within(dialog).getByText('Paquete')).toBeInTheDocument();
    expect(within(dialog).getByText(/3 de 5 créditos/)).toBeInTheDocument();
  });

  it('keeps the pill visible with a clear zero state', async () => {
    stubMemberPasses({
      passes: [],
      summary: makeSummary({ availableCredits: 0, activePasses: 0, nextExpiresAt: null }),
    });

    renderWithProviders(<BookingPage />, { initialUser: member });

    const pill = await screen.findByTestId('passes-pill', {}, WAIT);
    await waitFor(() => expect(pill).toHaveTextContent('Sin créditos'));
    expect(screen.getByText('Pide un pase en recepción.')).toBeInTheDocument();
  });

  it('does not mistake an unavailable balance for zero credits', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = new URL(String(input), 'http://localhost');
        if (url.pathname.endsWith('/passes/me')) {
          return Promise.resolve(
            json({ error: { code: 'INTERNAL', message: 'Unavailable' } }, 500),
          );
        }
        if (url.pathname.includes('/activities')) return Promise.resolve(json({ activities: [] }));
        if (url.pathname.includes('/sessions')) return Promise.resolve(json({ sessions: [] }));
        return Promise.resolve(json({}));
      }),
    );

    renderWithProviders(<BookingPage />, { initialUser: member });

    const pill = await screen.findByTestId('passes-pill', {}, WAIT);
    await waitFor(() => expect(pill).toHaveTextContent('Pases no disponibles'), WAIT);
    expect(screen.queryByText('Pide un pase en recepción.')).toBeNull();
  });
});

describe('passes query wiring', () => {
  it('builds stable query keys per member', () => {
    expect(queryKeys.passes.mine()).toEqual(['delta-gim', 'passes', 'me']);
    expect(queryKeys.passes.user('member-1')).toEqual(['delta-gim', 'passes', 'user', 'member-1']);
  });

  it('requests both pass endpoints and tolerates a partial envelope', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const path = String(input);
      if (path.endsWith('/passes/me')) return Promise.resolve(json({}));
      return Promise.resolve(json({ passes: [makePass()], summary: makeSummary() }));
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(listMyPasses()).resolves.toEqual({
      passes: [],
      summary: { availableCredits: 0, activePasses: 0, nextExpiresAt: null },
    });

    const result = await listUserPasses('member-1');
    expect(result.passes).toHaveLength(1);
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain('/passes/user/member-1');
  });
});
