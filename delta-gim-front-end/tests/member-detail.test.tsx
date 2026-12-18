import { ThemeProvider } from '@mui/material/styles';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../src/app/router';
import type { Activity } from '../src/features/activities/types';
import { AuthProvider } from '../src/features/auth/context';
import type { AuthUser } from '../src/features/auth/types';
import type { CreditMovement, Pass, PassSummary } from '../src/features/passes/types';
import type { Session } from '../src/features/sessions/types';
import type { TenantSettings } from '../src/features/settings/types';
import type { UserDetail } from '../src/features/users/types';
import { ApiError } from '../src/lib/api-client';
import { theme } from '../src/theme/theme';

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));

vi.mock('../src/lib/api-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/api-client')>();
  return { ...actual, apiFetch };
});

const WAIT = { timeout: 5_000 } as const;

const admin: AuthUser = {
  id: 'user-admin',
  email: 'admin@example.com',
  displayName: 'Admin',
  avatarUrl: null,
  roles: ['admin'],
  tenantId: 'tenant-1',
  status: 'active',
};

const reception: AuthUser = {
  id: 'user-reception',
  email: 'reception@example.com',
  displayName: 'Reception',
  avatarUrl: null,
  roles: ['reception'],
  tenantId: 'tenant-1',
  status: 'active',
};

const coach: AuthUser = {
  ...reception,
  id: 'user-coach',
  email: 'coach@example.com',
  displayName: 'Coach',
  roles: ['coach'],
};

const ada: UserDetail = {
  id: 'member-1',
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  avatarUrl: 'https://example.com/ada.png',
  roles: ['member'],
  status: 'active',
  memberNumber: 7,
  medical: { status: 'expired', expiresAt: '2026-01-15T00:00:00.000Z' },
  healthRecord: {
    bloodType: 'O+',
    insurance: 'OSDE',
    doctorName: 'Dr. House',
    conditions: ['asthma'],
    allergies: 'Penicillin',
    restrictions: 'No high-impact classes',
    emergencyContact: { name: 'Jane Runner', relationship: 'Madre', phone: '+54 11 5555 1234' },
    declaredBy: 'user-reception',
    declaredAt: '2026-02-01T10:00:00.000Z',
  },
  healthSummary: { alert: true, conditions: ['asthma'], allergies: true, restrictions: true },
};

const settings: TenantSettings = {
  whatsappNumber: null,
  supportHours: null,
  timezone: 'America/Argentina/Buenos_Aires',
  creditsPerClass: 1,
  generalCreditsForPersonal: 3,
  creditPackages: [{ name: 'Pack 8', credits: 8, price: 32000, validityDays: 30, kind: 'general' }],
  checkInGraceMinutes: 60,
  bookingCutoffMinutes: 60,
  memberCancelCutoffMinutes: null,
  memberDailyBookingLimit: null,
  bookingWindowDays: null,
  reminderLeadMinutes: 60,
  invitationExpiryDays: 7,
};

const pass: Pass = {
  id: 'pass-1',
  tenantId: 'tenant-1',
  userId: 'member-1',
  remaining: 3,
  granted: 5,
  type: 'pack',
  creditKind: 'general',
  expiresAt: '2030-01-01T00:00:00.000Z',
  grantedBy: 'user-reception',
  active: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const summary: PassSummary = {
  availableCredits: 3,
  generalCredits: 3,
  personalCredits: 0,
  activePasses: 1,
  nextExpiresAt: '2030-01-01T00:00:00.000Z',
};

const movements: CreditMovement[] = [
  {
    id: 'pass:pass-1',
    type: 'grant',
    at: '2026-02-01T10:00:00.000Z',
    credits: 5,
    expiresAt: '2030-01-01T00:00:00.000Z',
    passId: 'pass-1',
  },
];

interface CapturedCalls {
  readonly grants: unknown[];
  readonly medical: unknown[];
  readonly health: unknown[];
  readonly onBehalf: unknown[];
}

/** Activity shown beside the desk-booking rows. */
const ACTIVITY: Activity = {
  id: 'activity-1',
  tenantId: 'tenant-1',
  name: 'CrossFit',
  category: 'cross',
  durationMinutes: 60,
  defaultCapacity: 10,
  defaultCoachId: null,
  creditCost: null,
  creditKind: 'general',
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

/** A scheduled class a few hours from now, so it always lands in the 7-day window. */
function upcomingSession(id: string, hoursFromNow = 3, overrides: Partial<Session> = {}): Session {
  const start = new Date(Date.now() + hoursFromNow * 60 * 60 * 1000);
  const end = new Date(start.getTime() + 60 * 60 * 1000);
  return {
    id,
    tenantId: 'tenant-1',
    activityId: 'activity-1',
    coachId: null,
    coach: null,
    startAt: start.toISOString(),
    endAt: end.toISOString(),
    timezone: 'UTC',
    capacity: 10,
    bookedCount: 4,
    availableSpots: 6,
    waitingCount: 0,
    status: 'scheduled',
    source: 'manual',
    createdAt: start.toISOString(),
    updatedAt: start.toISOString(),
    ...overrides,
  };
}

interface StubOptions {
  readonly forbidden?: boolean;
  readonly user?: UserDetail;
  readonly settings?: TenantSettings;
  readonly sessions?: Session[];
  readonly activities?: Activity[];
  readonly summary?: PassSummary;
}

/** Member-detail stub: profile, passes, history, fee history and the mutations. */
function stubDetail({
  forbidden = false,
  user = ada,
  settings: tenantSettings = settings,
  sessions = [],
  activities = [ACTIVITY],
  summary: passesSummary = summary,
}: StubOptions = {}): CapturedCalls {
  const calls: CapturedCalls = { grants: [], medical: [], health: [], onBehalf: [] };

  apiFetch.mockImplementation((path: string, init?: RequestInit) => {
    const url = new URL(path, 'http://localhost');
    const method = (init?.method ?? 'GET').toUpperCase();

    if (url.pathname === '/users/member-1' && method === 'GET') {
      if (forbidden) {
        return Promise.reject(new ApiError(403, 'FORBIDDEN', 'Sin permiso'));
      }
      return Promise.resolve({ user });
    }

    if (url.pathname === '/settings' && method === 'GET') {
      return Promise.resolve({ settings: tenantSettings });
    }

    if (url.pathname === '/passes/user/member-1/history') {
      return Promise.resolve({ movements });
    }

    if (url.pathname === '/passes/user/member-1') {
      return Promise.resolve({ passes: [pass], summary: passesSummary });
    }

    if (url.pathname === '/passes' && method === 'POST') {
      const body = JSON.parse(String(init?.body)) as {
        userId: string;
        credits: number;
        expiresAt: string;
        type?: string;
        price?: number;
        packageName?: string;
      };
      calls.grants.push(body);
      return Promise.resolve({
        pass: { ...pass, id: 'pass-new', remaining: body.credits, granted: body.credits },
      });
    }

    if (url.pathname === '/users/member-1/medical' && method === 'PATCH') {
      calls.medical.push(JSON.parse(String(init?.body)));
      return Promise.resolve({ user });
    }

    if (url.pathname === '/users/member-1/health' && method === 'PUT') {
      calls.health.push(JSON.parse(String(init?.body)));
      return Promise.resolve({ user });
    }

    if (url.pathname === '/activities' && method === 'GET') {
      return Promise.resolve({ activities });
    }

    if (url.pathname === '/sessions' && method === 'GET') {
      return Promise.resolve({ sessions });
    }

    if (url.pathname.endsWith('/bookings/on-behalf') && method === 'POST') {
      calls.onBehalf.push({ path: url.pathname, body: JSON.parse(String(init?.body)) });
      return Promise.resolve({
        booking: {
          id: 'booking-1',
          tenantId: 'tenant-1',
          sessionId: 'session-1',
          userId: 'member-1',
          status: 'booked',
          bookedAt: new Date().toISOString(),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      });
    }

    return Promise.resolve({});
  });

  return calls;
}

function renderDetail(actor: AuthUser = reception) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: 0 } },
  });
  const router = createMemoryRouter(routes, {
    initialEntries: ['/staff/passes/member-1'],
  });

  return {
    router,
    ...render(
      <ThemeProvider theme={theme} defaultMode="dark">
        <QueryClientProvider client={queryClient}>
          <AuthProvider initialUser={actor}>
            <RouterProvider router={router} />
          </AuthProvider>
        </QueryClientProvider>
      </ThemeProvider>,
    ),
  };
}

beforeEach(() => {
  apiFetch.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('member detail screen', () => {
  it('renders identity, avatar, passes and credit movements', async () => {
    stubDetail();
    renderDetail();

    expect(await screen.findByRole('heading', { name: 'Ada Lovelace' }, WAIT)).toBeInTheDocument();
    expect(screen.getByText('#7')).toBeInTheDocument();
    expect(screen.getAllByText('Vencido').length).toBeGreaterThan(0);

    const avatar = screen.getByTestId('member-avatar');
    expect(avatar).toHaveAttribute('data-avatar-src', 'https://example.com/ada.png');

    expect(screen.getByText('Paquete')).toBeInTheDocument();
    expect(screen.getByText('Créditos otorgados')).toBeInTheDocument();
  });

  it('shows credits and passes with no cuota section', async () => {
    stubDetail();
    renderDetail();

    await screen.findByRole('heading', { name: 'Ada Lovelace' }, WAIT);

    const credits = await screen.findByRole('region', { name: 'Créditos' }, WAIT);
    expect(within(credits).getByText(/3 créditos disponibles/)).toBeInTheDocument();

    expect(screen.queryByRole('region', { name: 'Cuota' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Pagos de cuota' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Registrar pago' })).toBeNull();
    expect(screen.queryByText(/Membresía/)).toBeNull();
  });

  it('shows the general and personal credit breakdown in the Créditos card', async () => {
    stubDetail({
      summary: {
        availableCredits: 5,
        generalCredits: 3,
        personalCredits: 2,
        activePasses: 2,
        nextExpiresAt: '2030-01-01T00:00:00.000Z',
      },
    });
    renderDetail();

    await screen.findByRole('heading', { name: 'Ada Lovelace' }, WAIT);
    const credits = await screen.findByRole('region', { name: 'Créditos' }, WAIT);

    const general = within(credits).getByTestId('member-credit-general');
    expect(within(general).getByText('Generales')).toBeInTheDocument();
    expect(within(general).getByText('3')).toBeInTheDocument();

    const personal = within(credits).getByTestId('member-credit-personal');
    expect(within(personal).getByText('Personalizados')).toBeInTheDocument();
    expect(within(personal).getByText('2')).toBeInTheDocument();

    expect(within(credits).getByText(/5 créditos disponibles/)).toBeInTheDocument();
  });

  it('grants custom credits with the chosen days and no sale', async () => {
    const calls = stubDetail();
    const user = userEvent.setup();
    renderDetail(admin);

    await screen.findByRole('heading', { name: 'Ada Lovelace' }, WAIT);

    await user.click(screen.getByRole('button', { name: 'Otorgar créditos' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Otorgar créditos a Ada Lovelace',
    });

    // The bundle type is derived by the backend, so the dialog no longer asks.
    expect(within(dialog).queryByRole('combobox', { name: 'Tipo de pase' })).toBeNull();

    const credits = within(dialog).getByLabelText(/^Créditos/);
    await user.clear(credits);
    await user.type(credits, '5');
    const days = within(dialog).getByLabelText(/^Vigencia/);
    await user.clear(days);
    await user.type(days, '60');
    await user.click(within(dialog).getByRole('button', { name: 'Otorgar' }));

    expect(await screen.findByText('Pases otorgados.', {}, WAIT)).toBeInTheDocument();

    expect(calls.grants).toHaveLength(1);
    const body = calls.grants[0] as {
      userId: string;
      credits: number;
      expiresAt: string;
      creditKind?: string;
      price?: number;
      packageName?: string;
    };
    expect(body.userId).toBe('member-1');
    expect(body.credits).toBe(5);
    expect(body).not.toHaveProperty('type');
    expect(body.creditKind).toBe('general');
    expect(body.price).toBeUndefined();
    expect(body.packageName).toBeUndefined();
    expect(body.expiresAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  });

  it('auto-fills a package and sends its price and name as a sale', async () => {
    const calls = stubDetail();
    const user = userEvent.setup();
    renderDetail();

    await screen.findByRole('heading', { name: 'Ada Lovelace' }, WAIT);

    await user.click(screen.getByRole('button', { name: 'Otorgar créditos' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Otorgar créditos a Ada Lovelace',
    });

    await user.click(within(dialog).getByRole('combobox', { name: 'Paquete' }));
    const listbox = await screen.findByRole('listbox');
    await user.click(within(listbox).getByRole('option', { name: /Pack 8/ }));

    expect(within(dialog).getByLabelText(/^Créditos/)).toHaveValue(8);
    expect(within(dialog).getByLabelText(/^Vigencia/)).toHaveValue(30);
    expect(within(dialog).getByText(/Se cobrarán/)).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Otorgar' }));

    expect(await screen.findByText('Pases otorgados.', {}, WAIT)).toBeInTheDocument();
    expect(calls.grants).toHaveLength(1);
    expect(calls.grants[0]).toMatchObject({
      userId: 'member-1',
      credits: 8,
      price: 32000,
      packageName: 'Pack 8',
    });
  });

  it('sends the chosen payment method when selling a package', async () => {
    const calls = stubDetail();
    const user = userEvent.setup();
    renderDetail();

    await screen.findByRole('heading', { name: 'Ada Lovelace' }, WAIT);
    await user.click(screen.getByRole('button', { name: 'Otorgar créditos' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Otorgar créditos a Ada Lovelace',
    });

    await user.click(within(dialog).getByRole('combobox', { name: 'Paquete' }));
    const packageList = await screen.findByRole('listbox');
    await user.click(within(packageList).getByRole('option', { name: /Pack 8/ }));

    await user.click(within(dialog).getByRole('combobox', { name: 'Método de pago' }));
    const methodList = await screen.findByRole('listbox');
    await user.click(within(methodList).getByRole('option', { name: 'Tarjeta' }));

    await user.click(within(dialog).getByRole('button', { name: 'Otorgar' }));

    expect(await screen.findByText('Pases otorgados.', {}, WAIT)).toBeInTheDocument();
    expect(calls.grants).toHaveLength(1);
    expect(calls.grants[0]).toMatchObject({
      userId: 'member-1',
      price: 32000,
      packageName: 'Pack 8',
      method: 'card',
    });
  });

  it('defaults the package sale to cash and hides the method on a custom grant', async () => {
    const calls = stubDetail();
    const user = userEvent.setup();
    renderDetail(admin);

    await screen.findByRole('heading', { name: 'Ada Lovelace' }, WAIT);
    await user.click(screen.getByRole('button', { name: 'Otorgar créditos' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Otorgar créditos a Ada Lovelace',
    });

    // A custom grant is not a sale, so the payment method is not offered.
    expect(within(dialog).queryByRole('combobox', { name: 'Método de pago' })).toBeNull();

    await user.click(within(dialog).getByRole('combobox', { name: 'Paquete' }));
    const packageList = await screen.findByRole('listbox');
    await user.click(within(packageList).getByRole('option', { name: /Pack 8/ }));

    await user.click(within(dialog).getByRole('button', { name: 'Otorgar' }));

    expect(await screen.findByText('Pases otorgados.', {}, WAIT)).toBeInTheDocument();
    expect(calls.grants[0]).toMatchObject({ method: 'cash' });
  });

  it('sends the selected package credit family when selling', async () => {
    const calls = stubDetail({
      settings: {
        ...settings,
        creditPackages: [
          { name: 'Pack personal', credits: 4, price: 20000, validityDays: 30, kind: 'personal' },
        ],
      },
    });
    const user = userEvent.setup();
    renderDetail(admin);

    await screen.findByRole('heading', { name: 'Ada Lovelace' }, WAIT);
    await user.click(screen.getByRole('button', { name: 'Otorgar créditos' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Otorgar créditos a Ada Lovelace',
    });

    await user.click(within(dialog).getByRole('combobox', { name: 'Paquete' }));
    const listbox = await screen.findByRole('listbox');
    await user.click(within(listbox).getByRole('option', { name: /Pack personal/ }));

    expect(within(dialog).getByText(/Familia de crédito: Personalizado/)).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Otorgar' }));

    expect(await screen.findByText('Pases otorgados.', {}, WAIT)).toBeInTheDocument();
    expect(calls.grants).toHaveLength(1);
    expect(calls.grants[0]).toMatchObject({
      userId: 'member-1',
      credits: 4,
      creditKind: 'personal',
      packageName: 'Pack personal',
      price: 20000,
    });
  });

  it('offers a Personalizado option for a manual grant', async () => {
    stubDetail();
    const user = userEvent.setup();
    renderDetail(admin);

    await screen.findByRole('heading', { name: 'Ada Lovelace' }, WAIT);
    await user.click(screen.getByRole('button', { name: 'Otorgar créditos' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Otorgar créditos a Ada Lovelace',
    });

    await user.click(within(dialog).getByRole('combobox', { name: 'Paquete' }));
    const listbox = await screen.findByRole('listbox');
    expect(within(listbox).getByRole('option', { name: 'Personalizado' })).toBeInTheDocument();
  });

  it('updates the medical certificate expiry', async () => {
    const calls = stubDetail();
    const user = userEvent.setup();
    renderDetail();

    await screen.findByRole('heading', { name: 'Ada Lovelace' }, WAIT);

    await user.click(screen.getByRole('button', { name: 'Actualizar' }));
    const dialog = await screen.findByRole('dialog', { name: 'Actualizar apto médico' });

    const date = within(dialog).getByLabelText(/Vence/);
    fireEvent.change(date, { target: { value: '2030-12-31' } });
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));

    expect(await screen.findByText('Apto médico actualizado.', {}, WAIT)).toBeInTheDocument();
    expect(calls.medical).toEqual([{ expiresAt: '2030-12-31T23:59:59.999Z' }]);
  });

  it('shows the medical record summary on the staff profile', async () => {
    stubDetail();
    renderDetail();

    await screen.findByRole('heading', { name: 'Ada Lovelace' }, WAIT);
    const ficha = await screen.findByRole('region', { name: 'Ficha médica' }, WAIT);

    expect(within(ficha).getByText('Apto: Vencido')).toBeInTheDocument();
    expect(within(ficha).getByText('Alerta médica')).toBeInTheDocument();
    expect(within(ficha).getByText('Asma')).toBeInTheDocument();
    expect(within(ficha).getByText('Penicillin')).toBeInTheDocument();
    expect(within(ficha).getByText('Jane Runner · Madre')).toBeInTheDocument();
    expect(within(ficha).getByText('No high-impact classes')).toBeInTheDocument();
  });

  it('saves the medical record from the staff form and confirms', async () => {
    const calls = stubDetail();
    const user = userEvent.setup();
    renderDetail();

    await screen.findByRole('heading', { name: 'Ada Lovelace' }, WAIT);
    await user.click(screen.getByRole('button', { name: 'Editar ficha' }));

    const dialog = await screen.findByRole('dialog', { name: 'Ficha médica' });
    const allergies = within(dialog).getByLabelText('Alergias');
    await user.clear(allergies);
    await user.type(allergies, 'Nueces');
    await user.click(within(dialog).getByRole('checkbox', { name: 'Diabetes' }));
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));

    expect(await screen.findByText('Ficha médica guardada.', {}, WAIT)).toBeInTheDocument();
    expect(calls.health).toHaveLength(1);
    expect(calls.health[0]).toMatchObject({
      allergies: 'Nueces',
      conditions: ['asthma', 'diabetes'],
      emergencyContact: {
        name: 'Jane Runner',
        relationship: 'Madre',
        phone: '+54 11 5555 1234',
      },
    });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Ficha médica' })).toBeNull());
  });

  it('renders a forbidden state when the profile is not readable', async () => {
    stubDetail({ forbidden: true });
    renderDetail();

    expect(await screen.findByText('Acceso denegado', {}, WAIT)).toBeInTheDocument();
  });

  it('opens the desk booking dialog with the upcoming week of classes', async () => {
    stubDetail({ sessions: [upcomingSession('session-1')] });
    const user = userEvent.setup();
    renderDetail();

    await screen.findByRole('heading', { name: 'Ada Lovelace' }, WAIT);
    await user.click(screen.getByRole('button', { name: 'Anotar en clase' }));

    const dialog = await screen.findByRole('dialog', {
      name: 'Anotar a Ada Lovelace en una clase',
    });
    expect(await within(dialog).findByText('CrossFit', {}, WAIT)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: /CrossFit/ })).toBeInTheDocument();
  });

  it('books the member on their behalf from the member profile', async () => {
    const calls = stubDetail({ sessions: [upcomingSession('session-1')] });
    const user = userEvent.setup();
    renderDetail();

    await screen.findByRole('heading', { name: 'Ada Lovelace' }, WAIT);
    await user.click(screen.getByRole('button', { name: 'Anotar en clase' }));

    const dialog = await screen.findByRole('dialog', {
      name: 'Anotar a Ada Lovelace en una clase',
    });
    const row = await within(dialog).findByRole('button', { name: /CrossFit/ }, WAIT);
    await user.click(row);

    expect(
      await screen.findByText('Ada Lovelace se anotó en la clase.', {}, WAIT),
    ).toBeInTheDocument();
    expect(calls.onBehalf).toEqual([
      { path: '/sessions/session-1/bookings/on-behalf', body: { userId: 'member-1' } },
    ]);
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: 'Anotar a Ada Lovelace en una clase' }),
      ).toBeNull(),
    );
  });

  it('offers no bookable row for a sold-out class', async () => {
    const calls = stubDetail({
      sessions: [upcomingSession('session-1', 3, { availableSpots: 0, bookedCount: 10 })],
    });
    const user = userEvent.setup();
    renderDetail();

    await screen.findByRole('heading', { name: 'Ada Lovelace' }, WAIT);
    await user.click(screen.getByRole('button', { name: 'Anotar en clase' }));

    const dialog = await screen.findByRole('dialog', {
      name: 'Anotar a Ada Lovelace en una clase',
    });
    const row = await within(dialog).findByRole('button', { name: /Agotado/ }, WAIT);
    expect(row).toHaveAttribute('aria-disabled', 'true');
    expect(calls.onBehalf).toHaveLength(0);
  });

  it('hides the desk booking action from a coach-only actor', async () => {
    stubDetail();
    renderDetail(coach);

    await screen.findByRole('heading', { name: 'Ada Lovelace' }, WAIT);
    expect(screen.queryByRole('button', { name: 'Anotar en clase' })).toBeNull();
  });

  it('hides the Personalizado option from reception, who grants packages only', async () => {
    stubDetail();
    const user = userEvent.setup();
    renderDetail();

    await screen.findByRole('heading', { name: 'Ada Lovelace' }, WAIT);
    await user.click(screen.getByRole('button', { name: 'Otorgar créditos' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Otorgar créditos a Ada Lovelace',
    });
    await user.click(within(dialog).getByRole('combobox', { name: 'Paquete' }));
    const listbox = await screen.findByRole('listbox');

    expect(within(listbox).queryByRole('option', { name: 'Personalizado' })).toBeNull();
  });
});
