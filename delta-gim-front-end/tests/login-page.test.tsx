import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LoginPage } from '../src/features/auth/pages/LoginPage';
import { AuthContext } from '../src/features/auth/context';
import type { AuthContextValue, AuthUser } from '../src/features/auth/types';
import { ApiError } from '../src/lib/api-client';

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

function renderLogin(login: AuthContextValue['login']) {
  const router = createMemoryRouter(
    [
      { path: '/login', element: <LoginPage /> },
      { path: '/staff', element: <div>staff-home</div> },
      { path: '/member', element: <div>member-home</div> },
    ],
    { initialEntries: ['/login'] },
  );

  return render(
    <AuthContext.Provider
      value={{
        user: null,
        roles: [],
        isAuthenticated: false,
        isLoading: false,
        login,
        logout: async () => {},
      }}
    >
      <RouterProvider router={router} />
    </AuthContext.Provider>,
  );
}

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

  it('explains that login is disabled without a configured client ID', () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', '');

    renderLogin(vi.fn());

    expect(screen.getByText(/no está configurado/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'continue with google' })).toBeNull();
  });
});
