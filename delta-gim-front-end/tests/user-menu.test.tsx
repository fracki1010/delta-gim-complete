import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { UserMenu } from '../src/components/auth/UserMenu';
import { AuthContext } from '../src/features/auth/context';
import type { AuthUser } from '../src/features/auth/types';

const user: AuthUser = {
  id: 'user-1',
  email: 'coach@example.com',
  displayName: 'Coach',
  avatarUrl: null,
  roles: ['coach'],
  tenantId: 'tenant-1',
  status: 'active',
};

describe('UserMenu', () => {
  it('calls logout and redirects to /login', async () => {
    const logout = vi.fn().mockResolvedValue(undefined);
    const router = createMemoryRouter(
      [
        { path: '/staff', element: <UserMenu /> },
        { path: '/login', element: <div>login-screen</div> },
      ],
      { initialEntries: ['/staff'] },
    );
    const events = userEvent.setup();

    render(
      <AuthContext.Provider
        value={{
          user,
          roles: user.roles,
          isAuthenticated: true,
          isLoading: false,
          isOffline: false,
          login: async () => user,
          logout,
        }}
      >
        <RouterProvider router={router} />
      </AuthContext.Provider>,
    );

    await events.click(screen.getByRole('button', { name: 'Menú de cuenta' }));
    await events.click(await screen.findByRole('menuitem', { name: 'Cerrar sesión' }));

    expect(logout).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('login-screen')).toBeInTheDocument();
  });

  it('navigates to Perfil from the account menu', async () => {
    const router = createMemoryRouter(
      [
        { path: '/staff', element: <UserMenu /> },
        { path: '/member/perfil', element: <div>profile-screen</div> },
      ],
      { initialEntries: ['/staff'] },
    );
    const events = userEvent.setup();

    render(
      <AuthContext.Provider
        value={{
          user,
          roles: user.roles,
          isAuthenticated: true,
          isLoading: false,
          isOffline: false,
          login: async () => user,
          logout: vi.fn().mockResolvedValue(undefined),
        }}
      >
        <RouterProvider router={router} />
      </AuthContext.Provider>,
    );

    await events.click(screen.getByRole('button', { name: 'Menú de cuenta' }));
    await events.click(await screen.findByRole('menuitem', { name: 'Perfil' }));

    expect(await screen.findByText('profile-screen')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/member/perfil');
  });

  it('navigates straight to the profile when profilePath is set', async () => {
    const router = createMemoryRouter(
      [
        { path: '/member', element: <UserMenu profilePath="/member/perfil" /> },
        { path: '/member/perfil', element: <div>profile-screen</div> },
      ],
      { initialEntries: ['/member'] },
    );
    const events = userEvent.setup();

    render(
      <AuthContext.Provider
        value={{
          user,
          roles: user.roles,
          isAuthenticated: true,
          isLoading: false,
          isOffline: false,
          login: async () => user,
          logout: vi.fn().mockResolvedValue(undefined),
        }}
      >
        <RouterProvider router={router} />
      </AuthContext.Provider>,
    );

    await events.click(screen.getByRole('button', { name: 'Ir a mi perfil' }));

    expect(await screen.findByText('profile-screen')).toBeInTheDocument();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
});
