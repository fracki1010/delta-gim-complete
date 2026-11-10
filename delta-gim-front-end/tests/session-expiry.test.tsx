import { ThemeProvider } from '@mui/material/styles';
import { act, render, screen, waitFor } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RequireAuth } from '../src/components/auth/RequireAuth';
import { RequireGuest } from '../src/components/auth/RequireGuest';
import { AuthProvider } from '../src/features/auth/context';
import { LoginPage } from '../src/features/auth/pages/LoginPage';
import type { AuthUser } from '../src/features/auth/types';
import { RootLayout } from '../src/layouts/RootLayout';
import { AUTH_EXPIRED_EVENT } from '../src/lib/api-client';
import { theme } from '../src/theme/theme';

vi.mock('@react-oauth/google', () => ({
  GoogleLogin: () => (
    <button type="button" onClick={() => undefined}>
      continue with google
    </button>
  ),
}));

const member: AuthUser = {
  id: 'user-1',
  email: 'member@example.com',
  displayName: 'Member',
  avatarUrl: null,
  roles: ['member'],
  tenantId: 'tenant-1',
  status: 'active',
};

const EXPIRED_NOTICE = 'Tu sesión expiró. Volvé a iniciar sesión con Google.';

function renderApp(initialEntry: string, initialUser: AuthUser | null) {
  const router = createMemoryRouter(
    [
      {
        path: '/',
        element: <RootLayout />,
        children: [
          {
            path: 'login',
            element: (
              <RequireGuest>
                <LoginPage />
              </RequireGuest>
            ),
          },
          {
            path: 'member',
            element: (
              <RequireAuth>
                <div>member-home</div>
              </RequireAuth>
            ),
          },
          { path: 'health', element: <div>health-screen</div> },
        ],
      },
    ],
    { initialEntries: [initialEntry] },
  );

  render(
    <ThemeProvider theme={theme} defaultMode="dark">
      <AuthProvider initialUser={initialUser}>
        <RouterProvider router={router} />
      </AuthProvider>
    </ThemeProvider>,
  );

  return router;
}

describe('session expiry redirect', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'test-client-id');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    window.history.replaceState({}, '', '/');
  });

  it('sends an authenticated visitor to login with an explanation', async () => {
    const router = renderApp('/member', member);

    expect(screen.getByText('member-home')).toBeInTheDocument();

    act(() => {
      window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT));
    });

    expect(await screen.findByText(EXPIRED_NOTICE)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
    expect(screen.queryByText('member-home')).toBeNull();

    // The flag is consumed so a later visit starts clean.
    await waitFor(() => expect(router.state.location.search).toBe(''));
  });

  it('leaves a normal login visit without the expiry notice', () => {
    renderApp('/login', null);

    expect(screen.queryByText(EXPIRED_NOTICE)).toBeNull();
  });

  it('does not hijack a public page', () => {
    const router = renderApp('/health', null);

    act(() => {
      window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT));
    });

    expect(router.state.location.pathname).toBe('/health');
    expect(screen.getByText('health-screen')).toBeInTheDocument();
  });
});
