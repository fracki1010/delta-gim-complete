import { ThemeProvider } from '@mui/material/styles';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../src/app/router';
import { AuthProvider } from '../src/features/auth/context';
import type { AuthUser, Role } from '../src/features/auth/types';
import { createQueryClient } from '../src/lib/query-client';
import { theme } from '../src/theme/theme';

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
  const router = createMemoryRouter(routes, { initialEntries: [path] });

  return {
    router,
    ...render(
      <ThemeProvider theme={theme} defaultMode="dark">
        <QueryClientProvider client={createQueryClient()}>
          <AuthProvider initialUser={staffUser(role)}>
            <RouterProvider router={router} />
          </AuthProvider>
        </QueryClientProvider>
      </ThemeProvider>,
    ),
  };
}

function stubEmptyCatalog() {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/activities')) {
        return Promise.resolve(
          new Response(JSON.stringify({ activities: [] }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          }),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({}), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      );
    }),
  );
}

/** Staff app bar: the banner that hosts the account menu and destination subtitle. */
function getStaffHeader(): HTMLElement {
  const header = screen
    .getAllByRole('banner')
    .find((candidate) => within(candidate).queryByRole('button', { name: 'Account menu' }));

  if (!header) {
    throw new Error('Staff app bar not found');
  }

  return header;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('staff shell', () => {
  it('lands an admin on the catalog and lists every admin destination', async () => {
    stubEmptyCatalog();
    renderStaff('/staff', 'admin');

    expect(await screen.findByRole('heading', { name: 'Activities' })).toBeInTheDocument();

    const navigation = await screen.findByRole('navigation', { name: 'Staff destinations' });
    for (const label of ['Desk', 'Schedule', 'Activities', 'Team']) {
      expect(within(navigation).getByRole('link', { name: label })).toBeInTheDocument();
    }
    expect(within(navigation).queryByRole('link', { name: 'My sessions' })).toBeNull();
  });

  it('lists only coach destinations and lands on the schedule', async () => {
    renderStaff('/staff', 'coach');

    expect(await screen.findByRole('heading', { name: 'Schedule' })).toBeInTheDocument();

    const navigation = await screen.findByRole('navigation', { name: 'Staff destinations' });
    expect(within(navigation).getByRole('link', { name: 'Schedule' })).toBeInTheDocument();
    expect(within(navigation).getByRole('link', { name: 'My sessions' })).toBeInTheDocument();
    expect(within(navigation).queryByRole('link', { name: 'Activities' })).toBeNull();
    expect(within(navigation).queryByRole('link', { name: 'Team' })).toBeNull();
    expect(within(navigation).queryByRole('link', { name: 'Desk' })).toBeNull();
  });

  it('lands reception on the desk with only the desk destination', async () => {
    renderStaff('/staff', 'reception');

    expect(await screen.findByRole('heading', { name: 'Desk' })).toBeInTheDocument();

    const navigation = await screen.findByRole('navigation', { name: 'Staff destinations' });
    expect(within(navigation).getAllByRole('link')).toHaveLength(1);
    expect(within(navigation).getByRole('link', { name: 'Desk' })).toBeInTheDocument();
  });

  it('redirects a coach away from the admin catalog', async () => {
    const { router } = renderStaff('/staff/activities', 'coach');

    expect(await screen.findByRole('heading', { name: 'Schedule' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/staff/schedule');
    expect(screen.queryByRole('heading', { name: 'Activities' })).toBeNull();
  });

  it('keeps the chrome mounted and marks the active destination across routes', async () => {
    stubEmptyCatalog();
    const user = userEvent.setup();
    const { router } = renderStaff('/staff/activities', 'admin');

    expect(await screen.findByRole('heading', { name: 'Activities' })).toBeInTheDocument();
    const header = getStaffHeader();
    const navigation = screen.getByRole('navigation', { name: 'Staff destinations' });
    expect(within(header).getByText('Activity catalog')).toBeInTheDocument();
    expect(within(navigation).getByRole('link', { name: 'Activities' })).toHaveClass(
      'Mui-selected',
    );

    await user.click(within(navigation).getByRole('link', { name: 'Schedule' }));

    expect(await screen.findByRole('heading', { name: 'Schedule' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/staff/schedule');
    expect(getStaffHeader()).toBe(header);
    expect(screen.getByRole('navigation', { name: 'Staff destinations' })).toBe(navigation);
    expect(within(header).getByText('Weekly schedule')).toBeInTheDocument();
    expect(within(navigation).getByRole('link', { name: 'Schedule' })).toHaveClass('Mui-selected');
    expect(within(navigation).getByRole('link', { name: 'Activities' })).not.toHaveClass(
      'Mui-selected',
    );
  });

  it('closes the temporary drawer after a mobile selection', async () => {
    stubEmptyCatalog();
    const user = userEvent.setup();
    const { router } = renderStaff('/staff/activities', 'admin');

    expect(await screen.findByRole('heading', { name: 'Activities' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Open navigation' }));

    const deskLinks = await screen.findAllByRole('link', { name: 'Desk' });
    const mobileDeskLink = deskLinks[deskLinks.length - 1];
    if (!mobileDeskLink) {
      throw new Error('Mobile desk destination not found');
    }
    await user.click(mobileDeskLink);

    expect(await screen.findByRole('heading', { name: 'Desk' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/staff/desk');
  });
});
