import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NotificationBell } from '../src/features/notifications/components/NotificationBell';
import type { AppNotification } from '../src/features/notifications/types';
import { apiFetch } from '../src/lib/api-client';
import { renderWithProviders } from './utils/renderWithProviders';

vi.mock('../src/lib/api-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/api-client')>();
  return { ...actual, apiFetch: vi.fn() };
});

const apiFetchMock = vi.mocked(apiFetch);

const WAIT = { timeout: 5_000 } as const;
const READ_AT = '2026-01-01T10:00:00.000Z';

function makeNotification(overrides: Partial<AppNotification> = {}): AppNotification {
  return {
    id: 'notification-1',
    type: 'pass_granted',
    title: 'Se te otorgaron créditos',
    body: 'Recepción te otorgó 3 créditos.',
    data: { credits: 3 },
    readAt: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

type ApiFetch = typeof apiFetch;

/** Route the mocked api-client by path; every unmatched call resolves empty. */
function stubApi(handler: (path: string, init?: RequestInit) => unknown): void {
  apiFetchMock.mockImplementation((async (path: string, init?: RequestInit) =>
    handler(path, init)) as ApiFetch);
}

function stubInbox(initial: AppNotification[]) {
  let inbox = initial.map((notification) => ({ ...notification }));
  let unreadCount = inbox.filter((notification) => notification.readAt === null).length;

  stubApi((path) => {
    if (path.startsWith('/notifications/me')) {
      return { notifications: inbox, unreadCount };
    }
    if (path === '/notifications/read-all') {
      inbox = inbox.map((notification) => ({
        ...notification,
        readAt: notification.readAt ?? READ_AT,
      }));
      unreadCount = 0;
      return undefined;
    }
    if (path.endsWith('/read')) {
      const id = decodeURIComponent(path.split('/').at(-2) ?? '');
      inbox = inbox.map((notification) =>
        notification.id === id ? { ...notification, readAt: READ_AT } : notification,
      );
      unreadCount = inbox.filter((notification) => notification.readAt === null).length;
      return undefined;
    }
    return undefined;
  });
}

afterEach(() => {
  vi.clearAllMocks();
});

describe('NotificationBell', () => {
  it('shows the unread badge and renders the inbox list', async () => {
    stubInbox([
      makeNotification({ id: 'n-1', title: '¡Se liberó un cupo!', body: 'Te promovimos.' }),
      makeNotification({ id: 'n-2', title: 'Clase cancelada', body: 'Te devolvimos 1 crédito.' }),
    ]);
    const user = userEvent.setup();

    renderWithProviders(<NotificationBell />);

    const bell = await screen.findByTestId('notification-bell', {}, WAIT);
    await waitFor(() => expect(within(bell).getByText('2')).toBeInTheDocument());

    await user.click(bell);

    const dialog = await screen.findByRole('dialog', {}, WAIT);
    expect(within(dialog).getByRole('heading', { name: 'Notificaciones' })).toBeInTheDocument();
    expect(within(dialog).getByText('¡Se liberó un cupo!')).toBeInTheDocument();
    expect(within(dialog).getByText('Clase cancelada')).toBeInTheDocument();
    expect(within(dialog).getByText('Te devolvimos 1 crédito.')).toBeInTheDocument();
    expect(within(dialog).getAllByTestId('notification-unread-dot')).toHaveLength(2);
  });

  it('marks every notification as read', async () => {
    stubInbox([
      makeNotification({ id: 'n-1' }),
      makeNotification({ id: 'n-2', title: 'Clase cancelada' }),
    ]);
    const user = userEvent.setup();

    renderWithProviders(<NotificationBell />);

    const bell = await screen.findByTestId('notification-bell', {}, WAIT);
    await waitFor(() => expect(within(bell).getByText('2')).toBeInTheDocument());

    await user.click(bell);
    const dialog = await screen.findByRole('dialog', {}, WAIT);
    await user.click(within(dialog).getByRole('button', { name: 'Marcar todo como leído' }));

    await waitFor(() => {
      expect(apiFetchMock).toHaveBeenCalledWith('/notifications/read-all', { method: 'PATCH' });
    });
    await waitFor(() =>
      expect(within(dialog).queryAllByTestId('notification-unread-dot')).toHaveLength(0),
    );
    expect(within(dialog).getByRole('button', { name: 'Marcar todo como leído' })).toBeDisabled();
  });

  it('shows the Spanish empty state', async () => {
    stubInbox([]);
    const user = userEvent.setup();

    renderWithProviders(<NotificationBell />);

    await user.click(await screen.findByTestId('notification-bell', {}, WAIT));

    const dialog = await screen.findByRole('dialog', {}, WAIT);
    expect(within(dialog).getByText('No tienes notificaciones.')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Marcar todo como leído' })).toBeDisabled();
  });
});
