import { ThemeProvider } from '@mui/material/styles';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LoginPage } from '../src/features/auth/pages/LoginPage';
import { AuthContext } from '../src/features/auth/context';
import type { AuthContextValue, AuthUser } from '../src/features/auth/types';
import { ApiError } from '../src/lib/api-client';
import { theme } from '../src/theme/theme';

vi.mock('@react-oauth/google', () => ({
  GoogleLogin: ({ onSuccess }: { onSuccess: (response: { credential?: string }) => void }) => (
    <button type="button" onClick={() => onSuccess({ credential: 'google-credential' })}>
      continue with google
    </button>
  ),
}));

const admin: AuthUser = {
  id: 'user-1',
  email: 'admin@example.com',
  displayName: 'Admin',
  avatarUrl: null,
  roles: ['admin'],
  tenantId: 'tenant-1',
  status: 'active',
};

function renderLogin(login: AuthContextValue['login'], initialEntry = '/login') {
  const router = createMemoryRouter(
    [
      { path: '/login', element: <LoginPage /> },
      { path: '/staff', element: <div>staff-home</div> },
      { path: '/member', element: <div>member-home</div> },
    ],
    { initialEntries: [initialEntry] },
  );

  const view = render(
    <ThemeProvider theme={theme} defaultMode="dark">
      <AuthContext.Provider
        value={{
          user: null,
          roles: [],
          isAuthenticated: false,
          isLoading: false,
          isOffline: false,
          login,
          logout: async () => {},
        }}
      >
        <RouterProvider router={router} />
      </AuthContext.Provider>
    </ThemeProvider>,
  );

  return { ...view, router };
}

const EXPIRED_NOTICE = 'Tu sesión expiró. Volvé a iniciar sesión con Google.';

describe('LoginPage', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'test-client-id');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('exchanges the Google credential and redirects by role', async () => {
    const login = vi.fn().mockResolvedValue(admin);
    const events = userEvent.setup();

    renderLogin(login);
    await events.click(screen.getByRole('button', { name: 'continue with google' }));

    expect(login).toHaveBeenCalledWith('google-credential');
    expect(await screen.findByText('staff-home')).toBeInTheDocument();
  });

  it('forwards the registration token from the URL to login', async () => {
    const login = vi.fn().mockResolvedValue(admin);
    const events = userEvent.setup();

    renderLogin(login, '/login?reg=reg-token-123');

    expect(screen.getByText('Vas a registrarte con un enlace del gimnasio.')).toBeInTheDocument();

    await events.click(screen.getByRole('button', { name: 'continue with google' }));

    expect(login).toHaveBeenCalledWith('google-credential', 'reg-token-123');
    expect(await screen.findByText('staff-home')).toBeInTheDocument();
  });

  it('calls login with the Google credential and routes members home', async () => {
    const member: AuthUser = {
      ...admin,
      id: 'user-2',
      roles: ['member'],
    };
    const login = vi.fn().mockResolvedValue(member);
    const events = userEvent.setup();

    renderLogin(login);
    await events.click(screen.getByRole('button', { name: 'continue with google' }));

    expect(login).toHaveBeenCalledTimes(1);
    expect(login).toHaveBeenCalledWith('google-credential');
    expect(await screen.findByText('member-home')).toBeInTheDocument();
  });

  it('renders the brand hero and invitation guidance', () => {
    renderLogin(vi.fn());

    expect(
      screen.getByRole('heading', { name: 'Iniciar sesión en DELTA GIM' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Entrená. Reservá. Repetí.')).toBeInTheDocument();
    expect(screen.getByText('El acceso es por invitación.')).toBeInTheDocument();
  });

  it('renders the custom branded Google button label', () => {
    renderLogin(vi.fn());

    expect(screen.getByText('Continuar con Google')).toBeInTheDocument();
  });

  it('shows an approval-pending message and stays unauthenticated', async () => {
    const login = vi
      .fn()
      .mockRejectedValue(new ApiError(403, 'ACCOUNT_PENDING', 'Account approval is pending'));
    const events = userEvent.setup();

    renderLogin(login);
    await events.click(screen.getByRole('button', { name: 'continue with google' }));

    expect(await screen.findByText(/pendiente de aprobación/i)).toBeInTheDocument();
    expect(screen.queryByText('staff-home')).toBeNull();
    expect(screen.queryByText('member-home')).toBeNull();
  });

  it('explains an expired session when arriving with the expired flag', async () => {
    const { router } = renderLogin(vi.fn(), '/login?expired=1');

    expect(screen.getByText(EXPIRED_NOTICE)).toBeInTheDocument();
    // The flag is consumed so reloads and later visits stay clean.
    await waitFor(() => expect(router.state.location.search).toBe(''));
    // The explanation survives the URL cleanup.
    expect(screen.getByText(EXPIRED_NOTICE)).toBeInTheDocument();
  });

  it('shows no expiry notice on a normal login visit', () => {
    renderLogin(vi.fn());

    expect(screen.queryByText(EXPIRED_NOTICE)).toBeNull();
  });

  it('keeps the expiry notice out of the way after a successful login', async () => {
    const login = vi.fn().mockResolvedValue(admin);
    const events = userEvent.setup();

    renderLogin(login, '/login?expired=1');

    expect(screen.getByText(EXPIRED_NOTICE)).toBeInTheDocument();

    await events.click(screen.getByRole('button', { name: 'continue with google' }));

    expect(await screen.findByText('staff-home')).toBeInTheDocument();
    expect(screen.queryByText(EXPIRED_NOTICE)).toBeNull();
  });

  it('explains that login is disabled without a configured client ID', () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', '');

    renderLogin(vi.fn());

    expect(screen.getByText(/no está configurado/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'continue with google' })).toBeNull();
  });
});
