import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../src/features/auth/context';
import { useAuth } from '../src/features/auth/hooks';
import type { AuthSession } from '../src/features/auth/api';
import type { AuthUser } from '../src/features/auth/types';
import {
  REFRESH_TOKEN_STORAGE_KEY,
  clearTokens,
  getAccessToken,
  getRefreshToken,
  setTokens,
} from '../src/features/auth/token-store';
import { AUTH_EXPIRED_EVENT } from '../src/lib/api-client';

vi.mock('../src/features/auth/api', () => ({
  bootstrapSession: vi.fn(),
  loginWithGoogle: vi.fn(),
  logoutSession: vi.fn(),
}));

import { bootstrapSession, loginWithGoogle, logoutSession } from '../src/features/auth/api';

const user: AuthUser = {
  id: 'user-1',
  email: 'admin@example.com',
  displayName: 'Admin',
  avatarUrl: null,
  roles: ['admin'],
  tenantId: 'tenant-1',
  status: 'active',
};

const session: AuthSession = {
  user,
  accessToken: 'access-1',
  refreshToken: 'refresh-1',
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
      <button type="button" onClick={() => void login('credential', 'reg-token-123')}>
        login with registration token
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
    clearTokens();
    localStorage.clear();
  });

  it('restores the session from the persisted refresh token on mount', async () => {
    vi.mocked(bootstrapSession).mockResolvedValue(user);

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
    expect(bootstrapSession).toHaveBeenCalledTimes(1);
  });

  it('treats a failed bootstrap as guest state', async () => {
    vi.mocked(bootstrapSession).mockResolvedValue(null);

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

  it('uses initialUser as a test seam without bootstrapping', () => {
    render(
      <AuthProvider initialUser={user}>
        <Probe />
      </AuthProvider>,
    );

    expect(screen.getByTestId('loading')).toHaveTextContent('false');
    expect(screen.getByTestId('email')).toHaveTextContent('admin@example.com');
    expect(bootstrapSession).not.toHaveBeenCalled();
  });

  it('logs in with a Google credential and stores the token pair', async () => {
    vi.mocked(loginWithGoogle).mockResolvedValue(session);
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
    expect(getAccessToken()).toBe('access-1');
    expect(getRefreshToken()).toBe('refresh-1');
    expect(localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY)).toBe('refresh-1');
  });

  it('forwards a registration token to the Google login call', async () => {
    vi.mocked(loginWithGoogle).mockResolvedValue(session);
    const events = userEvent.setup();

    render(
      <AuthProvider initialUser={null}>
        <Probe />
      </AuthProvider>,
    );

    await events.click(screen.getByRole('button', { name: 'login with registration token' }));

    await waitFor(() => {
      expect(loginWithGoogle).toHaveBeenCalledWith('credential', 'reg-token-123');
    });
  });

  it('logs out, clears the stored tokens, and clears local auth state', async () => {
    setTokens({ accessToken: 'access-1', refreshToken: 'refresh-1' });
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
    expect(logoutSession).toHaveBeenCalledWith('refresh-1');
    expect(screen.getByTestId('email')).toHaveTextContent('none');
    expect(getAccessToken()).toBeNull();
    expect(getRefreshToken()).toBeNull();
  });

  it('clears the user and tokens when the session expires elsewhere', () => {
    setTokens({ accessToken: 'access-1', refreshToken: 'refresh-1' });

    render(
      <AuthProvider initialUser={user}>
        <Probe />
      </AuthProvider>,
    );

    act(() => {
      window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT));
    });

    expect(screen.getByTestId('authenticated')).toHaveTextContent('false');
    expect(getAccessToken()).toBeNull();
    expect(getRefreshToken()).toBeNull();
  });
});
