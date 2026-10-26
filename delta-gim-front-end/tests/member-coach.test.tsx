import { QueryClient } from '@tanstack/react-query';
import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '../src/features/auth/types';
import { CoachPage } from '../src/features/coach/pages/CoachPage';
import type { Session, SessionCoach } from '../src/features/sessions/types';
import { renderWithProviders } from './utils/renderWithProviders';

const member: AuthUser = {
  id: 'user-1',
  email: 'member@example.com',
  displayName: 'Member',
  avatarUrl: null,
  roles: ['member'],
  tenantId: 'tenant-1',
  status: 'active',
};

const ANA: SessionCoach = { id: 'coach-1', name: 'Ana Torres', avatarUrl: null };
const BRUNO: SessionCoach = { id: 'coach-2', name: 'Bruno Díaz', avatarUrl: null };

function sessionFixture(
  id: string,
  startAt: string,
  coach: SessionCoach | null,
  overrides: Partial<Session> = {},
): Session {
  return {
    id,
    tenantId: 'tenant-1',
    activityId: 'activity-cross',
    coachId: coach?.id ?? null,
    coach,
    startAt,
    endAt: new Date(Date.parse(startAt) + 3_600_000).toISOString(),
    timezone: 'UTC',
    capacity: 10,
    bookedCount: 4,
    availableSpots: 6,
    waitingCount: 0,
    status: 'scheduled',
    source: 'manual',
    createdAt: startAt,
    updatedAt: startAt,
    ...overrides,
  };
}

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

function stubSessions(sessions: Session[]) {
  const fetchMock = vi.fn((input: RequestInfo | URL) => {
    if (String(input).includes('/sessions')) return Promise.resolve(json({ sessions }));
    return Promise.resolve(json({}));
  });

  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function renderPage(queryClient?: QueryClient) {
  return renderWithProviders(<CoachPage />, { initialUser: member, queryClient });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('CoachPage', () => {
  it('derives unique coaches from the week with their class counts', async () => {
    stubSessions([
      sessionFixture('session-1', '2030-01-07T15:00:00.000Z', ANA),
      sessionFixture('session-2', '2030-01-08T16:00:00.000Z', ANA),
      sessionFixture('session-3', '2030-01-09T17:00:00.000Z', BRUNO),
    ]);

    renderPage();

    const cards = await screen.findAllByTestId('coach-card');
    expect(cards).toHaveLength(2);
    expect(screen.getAllByText('Ana Torres')).toHaveLength(1);
    expect(screen.getAllByText('Bruno Díaz')).toHaveLength(1);
    expect(screen.getByText('2 clases esta semana')).toBeInTheDocument();
    expect(screen.getByText('1 clase esta semana')).toBeInTheDocument();
    // The earliest upcoming class of each coach drives the card order and label.
    expect(within(cards[0] as HTMLElement).getByText(/7 ene/)).toBeInTheDocument();
    expect(within(cards[1] as HTMLElement).getByText(/9 ene/)).toBeInTheDocument();
  });

  it('ignores past classes, cancelled sessions, and sessions without a coach', async () => {
    stubSessions([
      sessionFixture('past', '2020-01-07T15:00:00.000Z', ANA),
      sessionFixture('cancelled', '2030-01-07T15:00:00.000Z', ANA, { status: 'cancelled' }),
      sessionFixture('unassigned', '2030-01-07T16:00:00.000Z', null),
    ]);

    renderPage();

    expect(
      await screen.findByText('Todavía no tenés clases con un coach esta semana.'),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('coach-card')).toBeNull();
  });

  it('renders an empty state when the week has no sessions', async () => {
    stubSessions([]);

    renderPage();

    expect(await screen.findByTestId('coach-empty')).toBeInTheDocument();
    expect(
      screen.getByText('Todavía no tenés clases con un coach esta semana.'),
    ).toBeInTheDocument();
  });

  it('renders a retryable error when the agenda fails', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new Error('offline'))),
    );

    renderPage(queryClient);

    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos cargar tus coaches.');
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  });
});
