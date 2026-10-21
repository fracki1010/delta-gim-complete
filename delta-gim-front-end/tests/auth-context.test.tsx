import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../src/features/auth/context';
import { useAuth } from '../src/features/auth/hooks';
import type { AuthUser } from '../src/features/auth/types';
import { AUTH_EXPIRED_EVENT, ApiError } from '../src/lib/api-client';

vi.mock('../src/features/auth/api', () => ({
  getCurrentUser: vi.fn(),
  loginWithGoogle: vi.fn(),
  logoutSession: vi.fn(),
}));

import { getCurrentUser, loginWithGoogle, logoutSession } from '../src/features/auth/api';

const user: AuthUser = {
  id: 'user-1',
  email: 'admin@example.com',
  displayName: 'Admin',
  avatarUrl: null,
  roles: ['admin'],
  tenantId: 'tenant-1',
  status: 'active',
};

function Probe() {
  const { user: current, isLoading, isAuthenticated, login, logout } = useAuth();

  return (
    <div>
      <span data-testid="loading">{String(isLoading)}</span>
      <span data-testid="authenticated">{String(isAuthenticated)}</span>
      <span data-testid="email">{current?.email ?? 'none'}</span>
      <button type="button" onClick={() => void login('credential')}>
        login
      </button>
      <button type="button" onClick={() => void logout()}>
        logout
      </button>
    </div>
  );
}

describe('AuthProvider', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('bootstraps the session from /auth/me', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(user);

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );

    expect(screen.getByTestId('loading')).toHaveTextContent('true');

    await waitFor(() => {
      expect(screen.getByTestId('email')).toHaveTextContent('admin@example.com');
    });

    expect(screen.getByTestId('loading')).toHaveTextContent('false');
    expect(screen.getByTestId('authenticated')).toHaveTextContent('true');
    expect(getCurrentUser).toHaveBeenCalledTimes(1);
  });

  it('treats a 401 bootstrap as guest state', async () => {
    vi.mocked(getCurrentUser).mockRejectedValue(
      new ApiError(401, 'AUTH_REQUIRED', 'Authentication required'),
    );

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('loading')).toHaveTextContent('false');
    });

    expect(screen.getByTestId('authenticated')).toHaveTextContent('false');
    expect(screen.getByTestId('email')).toHaveTextContent('none');
  });

  it('uses initialUser as a test seam without calling the API', () => {
    render(
      <AuthProvider initialUser={user}>
        <Probe />
      </AuthProvider>,
    );

    expect(screen.getByTestId('loading')).toHaveTextContent('false');
    expect(screen.getByTestId('email')).toHaveTextContent('admin@example.com');
    expect(getCurrentUser).not.toHaveBeenCalled();
  });

  it('logs in with a Google credential', async () => {
    vi.mocked(loginWithGoogle).mockResolvedValue(user);
    const events = userEvent.setup();

    render(
      <AuthProvider initialUser={null}>
        <Probe />
      </AuthProvider>,
    );

    await events.click(screen.getByRole('button', { name: 'login' }));

    await waitFor(() => {
      expect(screen.getByTestId('email')).toHaveTextContent('admin@example.com');
    });
    expect(loginWithGoogle).toHaveBeenCalledWith('credential');
  });

  it('logs out and clears local auth state', async () => {
    vi.mocked(logoutSession).mockResolvedValue(undefined);
    const events = userEvent.setup();

    render(
      <AuthProvider initialUser={user}>
        <Probe />
      </AuthProvider>,
    );

    await events.click(screen.getByRole('button', { name: 'logout' }));

    await waitFor(() => {
      expect(screen.getByTestId('authenticated')).toHaveTextContent('false');
    });
    expect(logoutSession).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('email')).toHaveTextContent('none');
  });

  it('clears the user when the session expires elsewhere', () => {
    render(
      <AuthProvider initialUser={user}>
        <Probe />
      </AuthProvider>,
    );

    act(() => {
      window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT));
    });

    expect(screen.getByTestId('authenticated')).toHaveTextContent('false');
  });
});
