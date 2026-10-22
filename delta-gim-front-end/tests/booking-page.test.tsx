import { afterEach, describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BookingPage } from '../src/features/booking/pages/BookingPage';
import { buildWeekDays, formatDayAriaLabel, startOfWeek } from '../src/features/booking/lib/dates';
import type { Activity } from '../src/features/activities/types';
import type { AuthUser } from '../src/features/auth/types';
import type { Session } from '../src/features/sessions/types';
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

const activities: Activity[] = [
  {
    id: 'activity-cross',
    tenantId: 'tenant-1',
    name: 'CrossFit',
    category: 'cross',
    durationMinutes: 60,
    defaultCapacity: 12,
    defaultCoachId: null,
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'activity-cycle',
    tenantId: 'tenant-1',
    name: 'Cycling',
    category: 'cycle',
    durationMinutes: 45,
    defaultCapacity: 10,
    defaultCoachId: null,
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

function sessionFixture(
  id: string,
  activityId: string,
  startAt: string,
  availableSpots: number,
  overrides: Partial<Session> = {},
): Session {
  return {
    id,
    tenantId: 'tenant-1',
    activityId,
    coachId: null,
    coach: null,
    startAt,
    endAt: new Date(Date.parse(startAt) + 3_600_000).toISOString(),
    timezone: 'UTC',
    capacity: 10,
    bookedCount: 10 - availableSpots,
    availableSpots,
    waitingCount: 0,
    status: 'scheduled',
    source: 'manual',
    createdAt: startAt,
    updatedAt: startAt,
    ...overrides,
  };
}

const weekDays = buildWeekDays(startOfWeek());
const monday = weekDays[0] as string;
const tuesday = weekDays[1] as string;

function agendaSessions(): Session[] {
  return [
    sessionFixture('monday-cross', 'activity-cross', `${monday}T15:00:00.000Z`, 5),
    sessionFixture('monday-cycle', 'activity-cycle', `${monday}T17:00:00.000Z`, 2),
    sessionFixture('tuesday-cross', 'activity-cross', `${tuesday}T16:00:00.000Z`, 0),
  ];
}

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

function stubAgenda(sessions: Session[]) {
  const fetchMock = vi.fn((input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('/activities')) return Promise.resolve(json({ activities }));
    if (url.includes('/sessions')) return Promise.resolve(json({ sessions }));
    return Promise.resolve(json({}));
  });

  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function sessionsCalls(fetchMock: ReturnType<typeof stubAgenda>): number {
  return fetchMock.mock.calls.filter(([input]) => String(input).includes('/sessions')).length;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('BookingPage', () => {
  it('renders skeleton cards while the agenda loads', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>(() => {})),
    );

    renderWithProviders(<BookingPage />, { initialUser: member });

    expect(await screen.findAllByTestId('class-skeleton')).not.toHaveLength(0);
  });

  it('filters by day and category without another agenda request', async () => {
    const user = userEvent.setup();
    const fetchMock = stubAgenda(agendaSessions());

    renderWithProviders(<BookingPage />, { initialUser: member });

    expect(await screen.findAllByTestId('class-card')).toHaveLength(2);

    await user.click(screen.getByRole('button', { name: formatDayAriaLabel(tuesday) }));
    await waitFor(() => expect(screen.getAllByTestId('class-card')).toHaveLength(1));
    expect(screen.queryByText('Cycling')).toBeNull();

    await user.click(screen.getByRole('button', { name: formatDayAriaLabel(monday) }));
    await waitFor(() => expect(screen.getAllByTestId('class-card')).toHaveLength(2));

    await user.click(screen.getByRole('button', { name: /Cycle/ }));
    await waitFor(() => expect(screen.getAllByTestId('class-card')).toHaveLength(1));
    expect(screen.getByText('Cycling')).toBeInTheDocument();
    expect(screen.queryByText('CrossFit')).toBeNull();

    expect(sessionsCalls(fetchMock)).toBe(1);
  });

  it('renders an empty state for a classless day', async () => {
    stubAgenda([]);

    renderWithProviders(<BookingPage />, { initialUser: member });

    expect(await screen.findByText('No hay clases programadas')).toBeInTheDocument();
  });

  it('shows the resolved coach and the waitlist depth when sold out', async () => {
    stubAgenda([
      sessionFixture('monday-cross', 'activity-cross', `${monday}T15:00:00.000Z`, 0, {
        coach: { id: 'coach-1', name: 'Coach Ana', avatarUrl: null },
        waitingCount: 3,
      }),
    ]);

    renderWithProviders(<BookingPage />, { initialUser: member });

    expect(await screen.findByText('Coach Ana')).toBeInTheDocument();
    expect(await screen.findByText('Agotado · 3 en espera')).toBeInTheDocument();
  });

  it('renders a retryable error when the agenda fails', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new Error('offline'))),
    );

    renderWithProviders(<BookingPage />, { initialUser: member, queryClient });

    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos cargar la agenda.');
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  });
});
