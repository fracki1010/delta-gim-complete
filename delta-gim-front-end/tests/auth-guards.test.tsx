import { render, screen } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { RequireAuth } from '../src/components/auth/RequireAuth';
import { RequireGuest } from '../src/components/auth/RequireGuest';
import { RequireRole } from '../src/components/auth/RequireRole';
import { AuthContext } from '../src/features/auth/context';
import type { AuthContextValue, AuthUser } from '../src/features/auth/types';

const member: AuthUser = {
  id: 'user-1',
  email: 'member@example.com',
  displayName: 'Member',
  avatarUrl: null,
  roles: ['member'],
  tenantId: 'tenant-1',
  status: 'active',
};

const superAdmin: AuthUser = { ...member, id: 'user-2', roles: ['super_admin'], tenantId: null };

function authValue(overrides: Partial<AuthContextValue> = {}): AuthContextValue {
  return {
    user: null,
    roles: [],
    isAuthenticated: false,
    isLoading: false,
    isOffline: false,
    login: async () => member,
    logout: async () => {},
    ...overrides,
  };
}

function renderAt(path: string, value: AuthContextValue, element: ReactNode) {
  const router = createMemoryRouter(
    [
      { path: '/', element: <div>home-screen</div> },
      { path: '/login', element: <div>login-screen</div> },
      { path: '/member', element: <div>member-home</div> },
      { path: '/staff', element: <div>staff-home</div> },
      { path: '/protected', element },
    ],
    { initialEntries: [path] },
  );

  return render(
    <AuthContext.Provider value={value}>
      <RouterProvider router={router} />
    </AuthContext.Provider>,
  );
}

describe('RequireAuth', () => {
  it('renders a loading state and does not redirect while bootstrapping', () => {
    renderAt('/protected', authValue({ isLoading: true }), <RequireAuth>protected</RequireAuth>);

    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.queryByText('protected')).toBeNull();
    expect(screen.queryByText('login-screen')).toBeNull();
  });

  it('redirects guests to the login page', () => {
    renderAt('/protected', authValue(), <RequireAuth>protected</RequireAuth>);

    expect(screen.queryByText('protected')).toBeNull();
    expect(screen.getByText('login-screen')).toBeInTheDocument();
  });

  it('renders content for an authenticated user', () => {
    renderAt(
      '/protected',
      authValue({ user: member, roles: member.roles, isAuthenticated: true }),
      <RequireAuth>protected</RequireAuth>,
    );

    expect(screen.getByText('protected')).toBeInTheDocument();
  });
});

describe('RequireGuest', () => {
  it('renders the login page for guests', () => {
    renderAt('/protected', authValue(), <RequireGuest>guest-content</RequireGuest>);

    expect(screen.getByText('guest-content')).toBeInTheDocument();
  });

  it('redirects an authenticated user to their role home', () => {
    renderAt(
      '/protected',
      authValue({ user: member, roles: member.roles, isAuthenticated: true }),
      <RequireGuest>guest-content</RequireGuest>,
    );

    expect(screen.queryByText('guest-content')).toBeNull();
    expect(screen.getByText('member-home')).toBeInTheDocument();
  });
});

describe('RequireRole', () => {
  it('renders a loading state while the session bootstraps', () => {
    renderAt(
      '/protected',
      authValue({ isLoading: true }),
      <RequireRole allow={['admin']}>protected</RequireRole>,
    );

    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.queryByText('protected')).toBeNull();
  });

  it('lets super_admin through any tenant role gate', () => {
    renderAt(
      '/protected',
      authValue({ user: superAdmin, roles: superAdmin.roles, isAuthenticated: true }),
      <RequireRole allow={['admin']}>protected</RequireRole>,
    );

    expect(screen.getByText('protected')).toBeInTheDocument();
  });

  it('redirects an authenticated user with the wrong role home', () => {
    renderAt(
      '/protected',
      authValue({ user: member, roles: member.roles, isAuthenticated: true }),
      <RequireRole allow={['admin']}>protected</RequireRole>,
    );

    expect(screen.queryByText('protected')).toBeNull();
    expect(screen.getByText('home-screen')).toBeInTheDocument();
  });

  it('redirects guests to the login page', () => {
    renderAt('/protected', authValue(), <RequireRole allow={['admin']}>protected</RequireRole>);

    expect(screen.queryByText('protected')).toBeNull();
    expect(screen.getByText('login-screen')).toBeInTheDocument();
  });
});
