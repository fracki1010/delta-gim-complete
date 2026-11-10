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
import { queryClient } from '../src/lib/query-client';
import { queryKeys } from '../src/lib/query-keys';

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
    // The singleton client persists across tests; start every case empty.
    queryClient.clear();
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

  it('stores the token pair before clearing cached queries on login', async () => {
    vi.mocked(loginWithGoogle).mockResolvedValue(session);
    // `clear()` re-subscribes active queries, so their first refetch happens
    // inside this call. It must already see the new bearer.
    const tokenAtClear: (string | null)[] = [];
    const originalClear = queryClient.clear.bind(queryClient);
    const clearSpy = vi.spyOn(queryClient, 'clear').mockImplementation(() => {
      tokenAtClear.push(getAccessToken());
      originalClear();
    });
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
    expect(tokenAtClear).toEqual(['access-1']);
    expect(getAccessToken()).toBe('access-1');

    clearSpy.mockRestore();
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

  it('clears member A cached queries on logout so member B never reads them', async () => {
    setTokens({ accessToken: 'access-1', refreshToken: 'refresh-1' });
    vi.mocked(logoutSession).mockResolvedValue(undefined);
    // Member A's screens cached their QR and pass balance under user-scoped keys.
    queryClient.setQueryData(queryKeys.users.myQr(), { token: 'member-a-qr' });
    queryClient.setQueryData(queryKeys.passes.mine(), { balance: 12 });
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
    expect(queryClient.getQueryData(queryKeys.users.myQr())).toBeUndefined();
    expect(queryClient.getQueryData(queryKeys.passes.mine())).toBeUndefined();
  });

  it('clears the query cache on a successful login before the next actor reads', async () => {
    vi.mocked(loginWithGoogle).mockResolvedValue(session);
    // Leftover data from a previous actor must not survive the new sign-in.
    queryClient.setQueryData(queryKeys.users.myQr(), { token: 'member-a-qr' });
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
    expect(queryClient.getQueryData(queryKeys.users.myQr())).toBeUndefined();
  });

  it('clears the query cache when the session expires', () => {
    queryClient.setQueryData(queryKeys.users.myQr(), { token: 'member-a-qr' });
    queryClient.setQueryData(queryKeys.passes.mine(), { balance: 3 });

    render(
      <AuthProvider initialUser={user}>
        <Probe />
      </AuthProvider>,
    );

    act(() => {
      window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT));
    });

    expect(queryClient.getQueryData(queryKeys.users.myQr())).toBeUndefined();
    expect(queryClient.getQueryData(queryKeys.passes.mine())).toBeUndefined();
  });

  it('keeps the query cache when an existing session is only restored', async () => {
    vi.mocked(bootstrapSession).mockResolvedValue(user);
    queryClient.setQueryData(queryKeys.users.myQr(), { token: 'member-a-qr' });

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('email')).toHaveTextContent('admin@example.com');
    });
    // Restoring the same actor is not a user change, so cached queries survive.
    expect(queryClient.getQueryData(queryKeys.users.myQr())).toEqual({ token: 'member-a-qr' });
  });
});
