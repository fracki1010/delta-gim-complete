import { screen } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../src/app/router';
import type { AuthUser, Role } from '../src/features/auth/types';
import { renderWithProviders } from './utils/renderWithProviders';

function authUser(role: Role): AuthUser {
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

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

/** Empty payloads so the lazy routes resolve without a real network. */
function stubData() {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname.includes('/notifications')) {
        return Promise.resolve(json({ notifications: [], unreadCount: 0 }));
      }
      if (url.pathname.includes('/bookings')) return Promise.resolve(json({ bookings: [] }));
      if (url.pathname.includes('/waitlist')) return Promise.resolve(json({ waitlist: [] }));
      if (url.pathname.includes('/sessions')) return Promise.resolve(json({ sessions: [] }));
      if (url.pathname.includes('/activities')) return Promise.resolve(json({ activities: [] }));
      if (url.pathname.includes('/users')) return Promise.resolve(json({ users: [] }));
      return Promise.resolve(json({}));
    }),
  );
}

function renderAt(path: string, user: AuthUser) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });

  return renderWithProviders(<RouterProvider router={router} />, { initialUser: user });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('app chrome', () => {
  it('renders a single app bar in the member area', async () => {
    stubData();
    renderAt('/member/ayuda', authUser('member'));

    expect(await screen.findByRole('heading', { name: 'Ayuda' })).toBeInTheDocument();
    // The root layout no longer adds a second brand header above the area bar.
    expect(screen.getAllByRole('banner')).toHaveLength(1);
  });

  it('renders a single app bar in the staff area', async () => {
    stubData();
    renderAt('/staff/activities', authUser('admin'));

    expect(await screen.findByRole('heading', { name: 'Actividades' })).toBeInTheDocument();
    expect(screen.getAllByRole('banner')).toHaveLength(1);
  });
});
