import { ThemeProvider } from '@mui/material/styles';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../src/app/router';
import { AuthProvider } from '../src/features/auth/context';
import type { AuthUser, Role } from '../src/features/auth/types';
import type { CreditPackage } from '../src/features/settings/types';
import { staffDestinationsForRoles } from '../src/features/staff/nav';
import { theme } from '../src/theme/theme';

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));

vi.mock('../src/lib/api-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/api-client')>();
  return { ...actual, apiFetch };
});

const WAIT = { timeout: 5_000 } as const;

interface Settings {
  whatsappNumber: string | null;
  supportHours: string | null;
  timezone: string;
  creditsPerClass: number;
  generalCreditsForPersonal: number;
  creditPackages: CreditPackage[];
  checkInGraceMinutes: number;
  bookingCutoffMinutes: number;
}

const DEFAULT_SETTINGS: Settings = {
  whatsappNumber: '+5491112345678',
  supportHours: 'Lunes a viernes de 8 a 22 h',
  timezone: 'America/Argentina/Buenos_Aires',
  creditsPerClass: 2,
  generalCreditsForPersonal: 3,
  creditPackages: [
    { name: '8 clases', credits: 8, price: 32000, validityDays: 30, kind: 'general' },
  ],
  checkInGraceMinutes: 60,
  bookingCutoffMinutes: 60,
};

/** In-memory settings stub: a PATCH mutates the document the GET returns. */
function stubSettings(initial: Settings = DEFAULT_SETTINGS): {
  calls: { path: string; init?: RequestInit }[];
  settings: () => Settings;
} {
  let current = { ...initial };
  const calls: { path: string; init?: RequestInit }[] = [];

  apiFetch.mockImplementation((path: string, init?: RequestInit) => {
    calls.push({ path, init });
    if (path === '/settings') {
      if (init?.method === 'PATCH' && typeof init.body === 'string') {
        current = { ...current, ...(JSON.parse(init.body) as Partial<Settings>) };
      }
      return Promise.resolve({ settings: current });
    }
    return Promise.resolve({});
  });

  return { calls, settings: () => current };
}

function staffUser(role: Role): AuthUser {
  return {
    id: `user-${role}`,
    email: `${role}@example.com`,
    displayName: role,
    avatarUrl: null,
    roles: [role],
    tenantId: 'tenant-1',
    status: 'active',
  };
}

function renderStaff(path: string, role: Role) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: 0 } },
  });
  const router = createMemoryRouter(routes, { initialEntries: [path] });

  return {
    router,
    ...render(
      <ThemeProvider theme={theme} defaultMode="dark">
        <QueryClientProvider client={queryClient}>
          <AuthProvider initialUser={staffUser(role)}>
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

describe('admin settings page', () => {
  it('loads the configured support contact at /staff/settings', async () => {
    stubSettings();
    renderStaff('/staff/settings/gym', 'admin');

    expect(await screen.findByRole('heading', { name: 'Gimnasio' }, WAIT)).toBeInTheDocument();
    expect(await screen.findByLabelText('WhatsApp de soporte')).toHaveValue('+5491112345678');
    expect(screen.getByLabelText('Horario de atención')).toHaveValue('Lunes a viernes de 8 a 22 h');
    expect(
      screen.getByText(/Este número recibe los mensajes de soporte de los socios/),
    ).toBeInTheDocument();
  });

  it('saves the number and the hours and confirms with a toast', async () => {
    const { calls } = stubSettings();
    const user = userEvent.setup();
    renderStaff('/staff/settings/gym', 'admin');

    const whatsapp = await screen.findByLabelText('WhatsApp de soporte');
    const hours = screen.getByLabelText('Horario de atención');

    await user.clear(whatsapp);
    await user.type(whatsapp, '+54 9 11 5555-4444');
    await user.clear(hours);
    await user.type(hours, 'Lunes a sábado de 9 a 20 h');
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(await screen.findByText('Ajustes guardados.')).toBeInTheDocument();

    const patch = calls.find((call) => call.init?.method === 'PATCH');
    expect(patch?.path).toBe('/settings');
    // Only the gym section's fields are sent; other areas stay untouched.
    expect(JSON.parse(String(patch?.init?.body))).toEqual({
      whatsappNumber: '+54 9 11 5555-4444',
      supportHours: 'Lunes a sábado de 9 a 20 h',
      timezone: 'America/Argentina/Buenos_Aires',
    });
  });

  it('saves credits per class and the credit packages in one PATCH', async () => {
    const { calls } = stubSettings({ ...DEFAULT_SETTINGS, creditPackages: [] });
    const user = userEvent.setup();
    renderStaff('/staff/settings/pricing', 'admin');

    const perClass = await screen.findByLabelText('Créditos por clase');
    await user.clear(perClass);
    await user.type(perClass, '3');

    await user.click(screen.getByRole('button', { name: 'Agregar paquete' }));
    await user.type(screen.getByLabelText('Nombre del paquete'), '10 clases');
    await user.clear(screen.getByLabelText('Créditos'));
    await user.type(screen.getByLabelText('Créditos'), '10');
    await user.clear(screen.getByLabelText('Precio'));
    await user.type(screen.getByLabelText('Precio'), '40000');
    await user.clear(screen.getByLabelText('Validez (días)'));
    await user.type(screen.getByLabelText('Validez (días)'), '45');

    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(await screen.findByText('Ajustes guardados.')).toBeInTheDocument();

    const patch = calls.find((call) => call.init?.method === 'PATCH');
    expect(patch?.path).toBe('/settings');
    expect(JSON.parse(String(patch?.init?.body))).toMatchObject({
      creditsPerClass: 3,
      creditPackages: [{ name: '10 clases', credits: 10, price: 40000, validityDays: 45 }],
    });
    expect(JSON.parse(String(patch?.init?.body))).not.toHaveProperty('cuotaPrice');
  });

  it('saves general credits for personalized classes and the package kind', async () => {
    const { calls } = stubSettings({ ...DEFAULT_SETTINGS, creditPackages: [] });
    const user = userEvent.setup();
    renderStaff('/staff/settings/pricing', 'admin');

    const general = await screen.findByLabelText('Créditos generales por personalizada');
    await user.clear(general);
    await user.type(general, '4');

    await user.click(screen.getByRole('button', { name: 'Agregar paquete' }));
    await user.type(screen.getByLabelText('Nombre del paquete'), '10 personales');
    await user.click(screen.getByRole('combobox', { name: 'Tipo de crédito' }));
    await user.click(await screen.findByRole('option', { name: 'Personalizado' }));

    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(await screen.findByText('Ajustes guardados.')).toBeInTheDocument();

    const patch = calls.find((call) => call.init?.method === 'PATCH');
    const body = JSON.parse(String(patch?.init?.body)) as {
      generalCreditsForPersonal: number;
      creditPackages: { name: string; kind: string }[];
    };
    expect(body.generalCreditsForPersonal).toBe(4);
    expect(body.creditPackages).toHaveLength(1);
    expect(body.creditPackages[0]).toMatchObject({ name: '10 personales', kind: 'personal' });
  });

  it('loads and saves the IANA timezone', async () => {
    const { calls } = stubSettings();
    const user = userEvent.setup();
    renderStaff('/staff/settings/gym', 'admin');

    const zone = await screen.findByLabelText('Zona horaria');
    expect(zone).toHaveValue('America/Argentina/Buenos_Aires');
    expect(
      screen.getByText('Formato IANA, por ejemplo America/Argentina/Buenos_Aires.'),
    ).toBeInTheDocument();

    await user.clear(zone);
    await user.type(zone, 'America/New_York');
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(await screen.findByText('Ajustes guardados.')).toBeInTheDocument();

    const patch = calls.find((call) => call.init?.method === 'PATCH');
    expect(patch?.path).toBe('/settings');
    expect(JSON.parse(String(patch?.init?.body))).toMatchObject({
      timezone: 'America/New_York',
    });
  });

  it('loads and saves the check-in grace minutes', async () => {
    const { calls } = stubSettings();
    const user = userEvent.setup();
    renderStaff('/staff/settings/attendance', 'admin');

    const grace = await screen.findByLabelText('Minutos de gracia para el check-in');
    expect(grace).toHaveValue(60);
    expect(screen.getByText('Cuánto después del fin se puede marcar presente')).toBeInTheDocument();

    await user.clear(grace);
    await user.type(grace, '90');
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(await screen.findByText('Ajustes guardados.')).toBeInTheDocument();

    const patch = calls.find((call) => call.init?.method === 'PATCH');
    expect(patch?.path).toBe('/settings');
    expect(JSON.parse(String(patch?.init?.body))).toMatchObject({ checkInGraceMinutes: 90 });
  });

  it('rejects check-in grace minutes outside 0 to 1440', async () => {
    const { calls } = stubSettings();
    const user = userEvent.setup();
    renderStaff('/staff/settings/attendance', 'admin');

    const grace = await screen.findByLabelText('Minutos de gracia para el check-in');
    await user.clear(grace);
    await user.type(grace, '1441');
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(
      screen.getByText('Los minutos de gracia deben ser un entero entre 0 y 1440.'),
    ).toBeInTheDocument();
    expect(calls.some((call) => call.init?.method === 'PATCH')).toBe(false);
  });

  it('does not offer a cuota price field', async () => {
    stubSettings();
    renderStaff('/staff/settings', 'admin');

    await screen.findByRole('heading', { name: 'Ajustes' }, WAIT);
    expect(screen.queryByLabelText(/cuota/i)).toBeNull();
    expect(screen.queryByText(/cuota/i)).toBeNull();
  });

  it('clears a blank field instead of storing an empty string', async () => {
    const { calls } = stubSettings();
    const user = userEvent.setup();
    renderStaff('/staff/settings/gym', 'admin');

    const whatsapp = await screen.findByLabelText('WhatsApp de soporte');
    await user.clear(whatsapp);
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    await screen.findByText('Ajustes guardados.');

    const patch = calls.find((call) => call.init?.method === 'PATCH');
    expect(JSON.parse(String(patch?.init?.body))).toMatchObject({ whatsappNumber: null });
  });

  it('rejects an invalid number before calling the API', async () => {
    const { calls } = stubSettings();
    const user = userEvent.setup();
    renderStaff('/staff/settings/gym', 'admin');

    const whatsapp = await screen.findByLabelText('WhatsApp de soporte');
    await user.clear(whatsapp);
    await user.type(whatsapp, '12345');
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(screen.getByText('El WhatsApp debe tener entre 8 y 15 dígitos.')).toBeInTheDocument();
    expect(calls.some((call) => call.init?.method === 'PATCH')).toBe(false);
  });
});

describe('settings navigation', () => {
  it('shows Ajustes to admins and hides it from reception', () => {
    const adminLabels = staffDestinationsForRoles(['admin']).map((entry) => entry.label);
    const receptionLabels = staffDestinationsForRoles(['reception']).map((entry) => entry.label);

    expect(adminLabels).toContain('Ajustes');
    expect(receptionLabels).not.toContain('Ajustes');
  });

  it('lists each configurable area on the settings index', async () => {
    stubSettings();
    renderStaff('/staff/settings', 'admin');

    expect(await screen.findByRole('heading', { name: 'Ajustes' }, WAIT)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Gimnasio/ })).toHaveAttribute(
      'href',
      '/staff/settings/gym',
    );
    expect(screen.getByRole('link', { name: /Créditos y precios/ })).toHaveAttribute(
      'href',
      '/staff/settings/pricing',
    );
    expect(screen.getByRole('link', { name: /Asistencia/ })).toHaveAttribute(
      'href',
      '/staff/settings/attendance',
    );
    expect(screen.getByRole('link', { name: /Inscripciones/ })).toHaveAttribute(
      'href',
      '/staff/settings/bookings',
    );
  });

  it('saves the booking cutoff and reminder from the Inscripciones section', async () => {
    const { calls } = stubSettings();
    const user = userEvent.setup();
    renderStaff('/staff/settings/bookings', 'admin');

    const cutoff = await screen.findByLabelText(
      'Cierre de inscripciones (minutos antes de la clase)',
    );
    await user.clear(cutoff);
    await user.type(cutoff, '30');
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(await screen.findByText('Ajustes guardados.')).toBeInTheDocument();
    const patch = calls.find((call) => call.init?.method === 'PATCH');
    expect(JSON.parse(String(patch?.init?.body))).toEqual({
      bookingWindowDays: null,
      memberCancelCutoffMinutes: null,
      memberDailyBookingLimit: null,
      bookingCutoffMinutes: 30,
      reminderLeadMinutes: 60,
    });
  });

  it('sends the user back to the index for an unknown section', async () => {
    stubSettings();
    renderStaff('/staff/settings/inexistente', 'admin');

    expect(await screen.findByRole('heading', { name: 'Ajustes' }, WAIT)).toBeInTheDocument();
  });

  it('saves the reminder lead from the Inscripciones section together with the cutoff', async () => {
    const { calls } = stubSettings();
    const user = userEvent.setup();
    renderStaff('/staff/settings/bookings', 'admin');

    const reminder = await screen.findByLabelText('Recordatorio antes de la clase (minutos)');
    await user.clear(reminder);
    await user.type(reminder, '30');
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(await screen.findByText('Ajustes guardados.')).toBeInTheDocument();
    const patch = calls.find((call) => call.init?.method === 'PATCH');
    expect(JSON.parse(String(patch?.init?.body))).toEqual({
      bookingWindowDays: null,
      memberCancelCutoffMinutes: null,
      memberDailyBookingLimit: null,
      bookingCutoffMinutes: 60,
      reminderLeadMinutes: 30,
    });
  });

  it('saves the invitation validity from its own section', async () => {
    const { calls } = stubSettings();
    const user = userEvent.setup();
    renderStaff('/staff/settings/invitations', 'admin');

    const days = await screen.findByLabelText('Días de validez de la invitación');
    await user.clear(days);
    await user.type(days, '14');
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(await screen.findByText('Ajustes guardados.')).toBeInTheDocument();
    const patch = calls.find((call) => call.init?.method === 'PATCH');
    expect(JSON.parse(String(patch?.init?.body))).toEqual({ invitationExpiryDays: 14 });
  });

  it('blocks an invitation validity above 365 days before calling the API', async () => {
    const { calls } = stubSettings();
    const user = userEvent.setup();
    renderStaff('/staff/settings/invitations', 'admin');

    const days = await screen.findByLabelText('Días de validez de la invitación');
    await user.clear(days);
    await user.type(days, '400');
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(
      await screen.findByText('Ingresá un número entero entre 1 y 365 días'),
    ).toBeInTheDocument();
    expect(calls.find((call) => call.init?.method === 'PATCH')).toBeUndefined();
  });

  it('saves the member daily booking limit as a whole number', async () => {
    const { calls } = stubSettings();
    const user = userEvent.setup();
    renderStaff('/staff/settings/bookings', 'admin');

    const limit = await screen.findByLabelText('Límite de reservas por día del socio');
    await user.clear(limit);
    await user.type(limit, '2');
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(await screen.findByText('Ajustes guardados.')).toBeInTheDocument();
    const patch = calls.find((call) => call.init?.method === 'PATCH');
    expect(JSON.parse(String(patch?.init?.body))).toMatchObject({ memberDailyBookingLimit: 2 });
  });

  it('saves a blank member cancel cutoff as null (no limit)', async () => {
    const { calls } = stubSettings();
    const user = userEvent.setup();
    renderStaff('/staff/settings/bookings', 'admin');

    const cancel = await screen.findByLabelText(
      'Cancelación del socio (minutos antes de la clase)',
    );
    await user.clear(cancel);
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(await screen.findByText('Ajustes guardados.')).toBeInTheDocument();
    const patch = calls.find((call) => call.init?.method === 'PATCH');
    expect(JSON.parse(String(patch?.init?.body))).toMatchObject({
      memberCancelCutoffMinutes: null,
      memberDailyBookingLimit: null,
    });
  });

  it('saves a member cancel cutoff in minutes', async () => {
    const { calls } = stubSettings();
    const user = userEvent.setup();
    renderStaff('/staff/settings/bookings', 'admin');

    const cancel = await screen.findByLabelText(
      'Cancelación del socio (minutos antes de la clase)',
    );
    await user.clear(cancel);
    await user.type(cancel, '120');
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(await screen.findByText('Ajustes guardados.')).toBeInTheDocument();
    const patch = calls.find((call) => call.init?.method === 'PATCH');
    expect(JSON.parse(String(patch?.init?.body))).toMatchObject({
      memberCancelCutoffMinutes: 120,
    });
  });

  it('saves a booking window in days from the Inscripciones section', async () => {
    const { calls } = stubSettings();
    const user = userEvent.setup();
    renderStaff('/staff/settings/bookings', 'admin');

    const window = await screen.findByLabelText('Ventana de reserva (días antes de la clase)');
    await user.clear(window);
    await user.type(window, '14');
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(await screen.findByText('Ajustes guardados.')).toBeInTheDocument();
    const patch = calls.find((call) => call.init?.method === 'PATCH');
    expect(JSON.parse(String(patch?.init?.body))).toMatchObject({ bookingWindowDays: 14 });
  });

  it('blocks a booking window above 365 days before calling the API', async () => {
    const { calls } = stubSettings();
    const user = userEvent.setup();
    renderStaff('/staff/settings/bookings', 'admin');

    const window = await screen.findByLabelText('Ventana de reserva (días antes de la clase)');
    await user.clear(window);
    await user.type(window, '400');
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(
      await screen.findByText('Ingresá un número entero entre 1 y 365 días, o dejalo vacío'),
    ).toBeInTheDocument();
    expect(calls.find((call) => call.init?.method === 'PATCH')).toBeUndefined();
  });
});
