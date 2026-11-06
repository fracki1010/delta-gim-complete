import { ThemeProvider } from '@mui/material/styles';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../src/app/router';
import { AuthProvider } from '../src/features/auth/context';
import type { AuthUser } from '../src/features/auth/types';
import type { Activity, ActivitySchedule } from '../src/features/activities/types';
import type { Session } from '../src/features/sessions/types';
import { createQueryClient } from '../src/lib/query-client';
import { theme } from '../src/theme/theme';
import { todayDateKey } from '../src/features/booking/lib/dates';

const member: AuthUser = {
  id: 'user-1',
  email: 'member@example.com',
  displayName: 'Member',
  avatarUrl: null,
  roles: ['member'],
  tenantId: 'tenant-1',
  status: 'active',
};

const activity: Activity = {
  id: 'activity-cross',
  tenantId: 'tenant-1',
  name: 'CrossFit',
  description: 'Entrenamiento funcional de alta intensidad.',
  category: 'cross',
  durationMinutes: 60,
  defaultCapacity: 12,
  defaultCoachId: 'coach-1',
  color: '#FF6B00',
  icon: 'fitness_center',
  creditCost: 2,
  creditKind: 'general',
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

function sessionFixture(id: string, startAt: string, availableSpots: number): Session {
  return {
    id,
    tenantId: 'tenant-1',
    activityId: activity.id,
    coachId: 'coach-1',
    coach: { id: 'coach-1', name: 'Coach Ana', avatarUrl: null },
    startAt,
    endAt: new Date(Date.parse(startAt) + 3_600_000).toISOString(),
    timezone: 'UTC',
    capacity: 12,
    bookedCount: 12 - availableSpots,
    availableSpots,
    waitingCount: 0,
    status: 'scheduled',
    source: 'manual',
    createdAt: startAt,
    updatedAt: startAt,
  };
}

function scheduleFixture(startAt: string | null): ActivitySchedule {
  return {
    activity,
    coach: { id: 'coach-1', name: 'Coach Ana' },
    sessions: startAt ? [sessionFixture('session-1', startAt, 5)] : [],
    nextSessionAt: startAt,
  };
}

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

interface StubOptions {
  readonly schedule: ActivitySchedule;
  readonly sessions?: Session[];
}

/** Route the schedule read, the catalog and the shell reads to fixtures. */
function stubFetch(options: StubOptions) {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/schedule')) return Promise.resolve(json(options.schedule));
      if (url.includes('/activities')) return Promise.resolve(json({ activities: [activity] }));
      if (url.includes('/bookings/me')) return Promise.resolve(json({ bookings: [] }));
      if (url.includes('/waitlist/me')) return Promise.resolve(json({ waitlist: [] }));
      if (/\/sessions\/[^/?]+$/.test(url)) {
        return Promise.resolve(json({ session: options.sessions?.[0] ?? null }));
      }
      if (url.includes('/sessions')) {
        return Promise.resolve(json({ sessions: options.sessions ?? [] }));
      }
      if (url.includes('/settings')) {
        return Promise.resolve(
          json({
            settings: {
              whatsappNumber: null,
              supportHours: null,
              creditsPerClass: 1,
              creditPackages: [],
            },
          }),
        );
      }
      return Promise.resolve(json({}));
    }),
  );
}

function renderAt(path: string, authProps: { readonly initialUser?: AuthUser | null } = {}) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });

  return {
    router,
    ...render(
      <ThemeProvider theme={theme} defaultMode="dark">
        <QueryClientProvider client={createQueryClient()}>
          <AuthProvider {...authProps}>
            <RouterProvider router={router} />
          </AuthProvider>
        </QueryClientProvider>
      </ThemeProvider>,
    ),
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('ActivityDetailPage', () => {
  it('renders the activity detail, its 24-hour schedule and the book action', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-01-07T12:00:00.000Z'));
    const today = todayDateKey();
    stubFetch({ schedule: scheduleFixture(`${today}T14:00:00.000Z`) });

    renderAt(`/member/actividades/${activity.id}`, { initialUser: member });

    expect(await screen.findByRole('heading', { name: 'CrossFit', level: 1 })).toBeInTheDocument();
    expect(screen.getByText('Cross')).toBeInTheDocument();
    expect(screen.getAllByText('Coach Ana').length).toBeGreaterThan(0);
    // A premium credit cost is surfaced as a tag.
    expect(screen.getByText('2 créditos')).toBeInTheDocument();

    expect(screen.getByRole('heading', { name: 'Horarios' })).toBeInTheDocument();
    expect(screen.getByText('Entrenamiento funcional de alta intensidad.')).toBeInTheDocument();
    expect(screen.getByText('60 min')).toBeInTheDocument();
    expect(screen.getByText('12 lugares')).toBeInTheDocument();
    expect(screen.queryByText('Ubicación')).toBeNull();
    expect(screen.getByText('2 créditos por clase')).toBeInTheDocument();

    // Schedule times stay in 24-hour format and anchor the card.
    const card = await screen.findByTestId('class-card');
    const time = within(card).getByTestId('class-card-time');
    expect(within(time).getByText('14:00')).toBeInTheDocument();
    expect(within(time).getByText('– 15:00')).toBeInTheDocument();
    expect(screen.queryByText(/2:00/)).toBeNull();

    expect(within(card).getByRole('button', { name: 'Reservar' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Volver a Reservar/ })).toBeInTheDocument();
  });

  it('marks a personalized activity on the detail and its class cards', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-01-07T12:00:00.000Z'));
    const today = todayDateKey();
    const personal: Activity = {
      ...activity,
      id: 'activity-pt',
      name: 'Personal trainer',
      creditKind: 'personal',
    };
    const startAt = `${today}T14:00:00.000Z`;
    const schedule: ActivitySchedule = {
      activity: personal,
      coach: null,
      sessions: [sessionFixture('session-1', startAt, 5)],
      nextSessionAt: startAt,
    };
    stubFetch({ schedule });

    renderAt(`/member/actividades/${personal.id}`, { initialUser: member });

    expect(
      await screen.findByRole('heading', { name: 'Personal trainer', level: 1 }),
    ).toBeInTheDocument();
    expect(screen.getAllByText('Personalizado').length).toBeGreaterThanOrEqual(2);

    const card = await screen.findByTestId('class-card');
    expect(within(card).getByText('Personalizado')).toBeInTheDocument();
  });

  it('renders the empty schedule message when there are no upcoming sessions', async () => {
    stubFetch({ schedule: scheduleFixture(null) });

    renderAt(`/member/actividades/${activity.id}`, { initialUser: member });

    expect(
      await screen.findByText('Esta actividad todavía no tiene horarios.'),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('class-card')).toBeNull();
  });

  it('opens the class detail from a booking card', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-01-07T12:00:00.000Z'));
    const today = todayDateKey();
    const startAt = `${today}T14:00:00.000Z`;
    stubFetch({
      schedule: scheduleFixture(startAt),
      sessions: [sessionFixture('session-1', startAt, 5)],
    });
    const user = userEvent.setup();

    const { router } = renderAt('/member', { initialUser: member });

    await user.click(await screen.findByRole('button', { name: 'Ver detalle de CrossFit' }));

    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/member/mis-clases/session-1'),
    );
    expect(await screen.findByRole('heading', { name: 'CrossFit', level: 1 })).toBeInTheDocument();
  });
});
