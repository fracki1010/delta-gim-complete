import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BookingPage } from '../src/features/booking/pages/BookingPage';
import { addDaysToKey, formatDayAriaLabel, todayDateKey } from '../src/features/booking/lib/dates';
import type { Activity } from '../src/features/activities/types';
import type { AuthUser } from '../src/features/auth/types';
import type { Booking } from '../src/features/bookings/types';
import type { Session } from '../src/features/sessions/types';
import { renderWithRouter } from './utils/renderWithProviders';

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
    creditCost: null,
    creditKind: 'general',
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
    creditCost: null,
    creditKind: 'general',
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

// A fixed noon keeps "today" stable and leaves room for past and upcoming
// sessions inside the same day.
const FIXED_NOW = new Date('2026-01-07T12:00:00.000Z');
const todayKey = '2026-01-07';
const tomorrowKey = '2026-01-08';

function bookingFixture(sessionId: string): Booking {
  const instant = '2026-01-01T00:00:00.000Z';
  return {
    id: `booking-${sessionId}`,
    tenantId: 'tenant-1',
    sessionId,
    userId: 'user-1',
    status: 'booked',
    bookedAt: instant,
    createdAt: instant,
    updatedAt: instant,
  };
}

function agendaSessions(): Session[] {
  return [
    sessionFixture('today-cross', 'activity-cross', `${todayKey}T15:00:00.000Z`, 5),
    sessionFixture('today-cycle', 'activity-cycle', `${todayKey}T17:00:00.000Z`, 2),
    sessionFixture('tomorrow-cross', 'activity-cross', `${tomorrowKey}T16:00:00.000Z`, 0),
  ];
}

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

function stubAgenda(
  sessions: Session[],
  catalog: Activity[] = activities,
  bookings: Booking[] = [],
) {
  const fetchMock = vi.fn((input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('/activities')) return Promise.resolve(json({ activities: catalog }));
    if (url.includes('/bookings/me')) return Promise.resolve(json({ bookings }));
    if (url.includes('/waitlist/me')) return Promise.resolve(json({ waitlist: [] }));
    if (url.includes('/sessions')) return Promise.resolve(json({ sessions }));
    return Promise.resolve(json({}));
  });

  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function sessionsCalls(fetchMock: ReturnType<typeof stubAgenda>): number {
  return fetchMock.mock.calls.filter(([input]) => String(input).includes('/sessions')).length;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(FIXED_NOW);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('BookingPage', () => {
  it('renders skeleton cards while the agenda loads', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>(() => {})),
    );

    renderWithRouter(<BookingPage />, { initialUser: member });

    expect(await screen.findAllByTestId('class-skeleton')).not.toHaveLength(0);
  });

  it('filters by day and category without another agenda request', async () => {
    const user = userEvent.setup();
    const fetchMock = stubAgenda(agendaSessions());

    renderWithRouter(<BookingPage />, { initialUser: member });

    // Start from a known day; the default is now "today".
    await user.click(screen.getByRole('button', { name: formatDayAriaLabel(todayKey) }));
    expect(await screen.findAllByTestId('class-card')).toHaveLength(2);

    await user.click(screen.getByRole('button', { name: formatDayAriaLabel(tomorrowKey) }));
    await waitFor(() => expect(screen.getAllByTestId('class-card')).toHaveLength(1));
    expect(screen.queryByText('Cycling')).toBeNull();

    await user.click(screen.getByRole('button', { name: formatDayAriaLabel(todayKey) }));
    await waitFor(() => expect(screen.getAllByTestId('class-card')).toHaveLength(2));

    await user.click(screen.getByRole('button', { name: /Cycle/ }));
    await waitFor(() => expect(screen.getAllByTestId('class-card')).toHaveLength(1));
    expect(screen.getByText('Cycling')).toBeInTheDocument();
    expect(screen.queryByText('CrossFit')).toBeNull();

    expect(sessionsCalls(fetchMock)).toBe(1);
  });

  it('renders class times in 24-hour format', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(FIXED_NOW);
    const today = todayDateKey();
    stubAgenda([sessionFixture('today-cross', 'activity-cross', `${today}T14:00:00.000Z`, 5)]);

    renderWithRouter(<BookingPage />, { initialUser: member });

    const time = await screen.findByTestId('class-card-time');
    expect(within(time).getByText('14:00')).toBeInTheDocument();
    expect(within(time).getByText('– 15:00')).toBeInTheDocument();
    expect(screen.queryByText(/2:00/)).toBeNull();
  });

  it('shows the activity name from the session when the catalog is inactive', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(FIXED_NOW);
    const today = todayDateKey();
    stubAgenda(
      [
        sessionFixture('today-yoga', 'activity-yoga', `${today}T15:00:00.000Z`, 5, {
          activity: { id: 'activity-yoga', name: 'Yoga', category: 'flexibility' },
        }),
      ],
      [],
    );

    renderWithRouter(<BookingPage />, { initialUser: member });

    // The active-only catalog is empty, so the name must come from the session.
    expect(await screen.findByText('Yoga')).toBeInTheDocument();
    expect(screen.queryByText('Clase')).toBeNull();
  });

  it('does not render a place line on the class card', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(FIXED_NOW);
    const today = todayDateKey();
    stubAgenda([sessionFixture('today-cross', 'activity-cross', `${today}T15:00:00.000Z`, 5)]);

    renderWithRouter(<BookingPage />, { initialUser: member });

    const card = await screen.findByTestId('class-card');
    const time = within(card).getByTestId('class-card-time');
    expect(within(time).getByText('15:00')).toBeInTheDocument();
    expect(within(time).getByText('– 16:00')).toBeInTheDocument();
    expect(within(card).queryByText(/Ubicación/)).toBeNull();
    expect(within(card).queryByText(/Sala|Zona/)).toBeNull();
  });

  it('renders the time as the visual anchor of the card', async () => {
    stubAgenda([sessionFixture('today-cross', 'activity-cross', `${todayKey}T15:00:00.000Z`, 5)]);

    renderWithRouter(<BookingPage />, { initialUser: member });

    const time = await screen.findByTestId('class-card-time');
    expect(within(time).getByText('15:00')).toBeInTheDocument();
    expect(within(time).getByText('– 16:00')).toBeInTheDocument();
  });

  it('renders an empty state for a classless day', async () => {
    stubAgenda([]);

    renderWithRouter(<BookingPage />, { initialUser: member });

    expect(await screen.findByText('No quedan clases por hoy')).toBeInTheDocument();
  });

  it('does not render sessions that already started', async () => {
    stubAgenda([
      sessionFixture('past-cross', 'activity-cross', `${todayKey}T09:00:00.000Z`, 5),
      sessionFixture('future-cycle', 'activity-cycle', `${todayKey}T15:00:00.000Z`, 5),
    ]);

    renderWithRouter(<BookingPage />, { initialUser: member });

    expect(await screen.findByText('Cycling')).toBeInTheDocument();
    expect(screen.queryByText('CrossFit')).toBeNull();
    expect(screen.getAllByTestId('class-card')).toHaveLength(1);
  });

  it('shows the empty state when today has only past sessions', async () => {
    stubAgenda([sessionFixture('past-cross', 'activity-cross', `${todayKey}T09:00:00.000Z`, 5)]);

    renderWithRouter(<BookingPage />, { initialUser: member });

    expect(await screen.findByText('No quedan clases por hoy')).toBeInTheDocument();
    expect(screen.queryByTestId('class-card')).toBeNull();
  });

  it('starts the window today and blocks the previous week', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(FIXED_NOW);
    const today = todayDateKey();
    const yesterday = addDaysToKey(today, -1);
    const lastVisibleDay = addDaysToKey(today, 6);
    const firstHiddenDay = addDaysToKey(today, 7);
    stubAgenda([]);
    const user = userEvent.setup();

    renderWithRouter(<BookingPage />, { initialUser: member });

    expect(await screen.findByText('No quedan clases por hoy')).toBeInTheDocument();
    // The window is [today .. today + 6]; the past is never rendered.
    expect(
      screen.getByRole('button', { name: formatDayAriaLabel(lastVisibleDay) }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: formatDayAriaLabel(yesterday) })).toBeNull();
    expect(screen.queryByRole('button', { name: formatDayAriaLabel(firstHiddenDay) })).toBeNull();

    // At the start of the window there is nothing behind today.
    expect(screen.getByRole('button', { name: 'Semana anterior' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Semana siguiente' })).toBeEnabled();

    await user.click(screen.getByRole('button', { name: 'Semana siguiente' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Semana anterior' })).toBeEnabled(),
    );

    // Returning to the today window disables it again.
    await user.click(screen.getByRole('button', { name: 'Semana anterior' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Semana anterior' })).toBeDisabled(),
    );
  });

  it('shows the resolved coach and the waitlist depth when sold out', async () => {
    const user = userEvent.setup();
    stubAgenda([
      sessionFixture('today-cross', 'activity-cross', `${todayKey}T15:00:00.000Z`, 0, {
        coach: { id: 'coach-1', name: 'Coach Ana', avatarUrl: null },
        waitingCount: 3,
      }),
    ]);

    renderWithRouter(<BookingPage />, { initialUser: member });
    await user.click(screen.getByRole('button', { name: formatDayAriaLabel(todayKey) }));

    expect(await screen.findByText('Coach Ana')).toBeInTheDocument();
    expect(await screen.findByText('Agotado · 3 en espera')).toBeInTheDocument();
  });

  it('keeps the booked status visible on the class card', async () => {
    stubAgenda(
      [sessionFixture('today-cross', 'activity-cross', `${todayKey}T15:00:00.000Z`, 5)],
      activities,
      [bookingFixture('today-cross')],
    );

    renderWithRouter(<BookingPage />, { initialUser: member });

    const card = await screen.findByTestId('class-card');
    expect(within(card).getByText('Reservada')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reservar' })).toBeNull();
  });

  it('renders a retryable error when the agenda fails', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new Error('offline'))),
    );

    renderWithRouter(<BookingPage />, { initialUser: member, queryClient });

    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos cargar la agenda.');
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  });

  it('defaults to today and marks it in the day carousel', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(FIXED_NOW);
    const today = todayDateKey();
    stubAgenda([sessionFixture('today-cross', 'activity-cross', `${today}T15:00:00.000Z`, 5)]);

    renderWithRouter(<BookingPage />, { initialUser: member });

    expect(await screen.findByText('CrossFit')).toBeInTheDocument();
    const todayChip = screen.getByRole('button', { name: formatDayAriaLabel(today) });
    expect(todayChip).toHaveAttribute('data-today', 'true');
    expect(todayChip).toHaveAttribute('aria-current', 'date');
  });

  it('jumps to the first upcoming day with sessions when today is empty', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(FIXED_NOW);
    const today = todayDateKey();
    const friday = addDaysToKey(today, 2);
    stubAgenda([sessionFixture('friday-cross', 'activity-cross', `${friday}T15:00:00.000Z`, 5)]);

    renderWithRouter(<BookingPage />, { initialUser: member });

    expect(await screen.findByText('CrossFit')).toBeInTheDocument();
    expect(screen.queryByText('No quedan clases por hoy')).toBeNull();
    expect(screen.getByRole('button', { name: formatDayAriaLabel(today) })).toHaveAttribute(
      'data-today',
      'true',
    );
  });

  it('respects a manually selected day instead of auto-advancing', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(FIXED_NOW);
    const today = todayDateKey();
    const friday = addDaysToKey(today, 2);
    const saturday = addDaysToKey(today, 3);
    stubAgenda([
      sessionFixture('friday-cross', 'activity-cross', `${friday}T15:00:00.000Z`, 5),
      sessionFixture('saturday-cycle', 'activity-cycle', `${saturday}T15:00:00.000Z`, 5),
    ]);
    const user = userEvent.setup();

    renderWithRouter(<BookingPage />, { initialUser: member });

    // The empty "today" advances to Friday, the first day with sessions.
    expect(await screen.findByText('CrossFit')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: formatDayAriaLabel(saturday) }));

    expect(await screen.findByText('Cycling')).toBeInTheDocument();
    expect(screen.queryByText('CrossFit')).toBeNull();
    // A later render must not move the selection back to the auto-chosen day.
    await waitFor(() => expect(screen.getByText('Cycling')).toBeInTheDocument());
    expect(screen.queryByText('CrossFit')).toBeNull();
  });
});
