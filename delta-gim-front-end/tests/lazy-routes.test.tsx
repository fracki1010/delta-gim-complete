import { ThemeProvider } from '@mui/material/styles';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { Suspense, lazy } from 'react';
import type { ComponentType } from 'react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../src/app/router';
import { AuthLoading } from '../src/components/auth/AuthLoading';
import { AuthProvider } from '../src/features/auth/context';
import type { AuthUser } from '../src/features/auth/types';
import { createQueryClient } from '../src/lib/query-client';
import { theme } from '../src/theme/theme';

vi.mock('@react-oauth/google', () => ({
  GoogleLogin: () => <button type="button">continue with google</button>,
}));

// A never-resolving bootstrap keeps the session in its loading state so the
// guards cannot redirect while the deferred decision is pending.
vi.mock('../src/features/auth/api', () => ({
  getCurrentUser: () => new Promise<never>(() => {}),
  loginWithGoogle: vi.fn(),
  logoutSession: vi.fn(),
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

function renderAt(path: string, authProps: { readonly initialUser?: AuthUser | null } = {}) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });

  return render(
    <ThemeProvider theme={theme} defaultMode="dark">
      <QueryClientProvider client={createQueryClient()}>
        <AuthProvider {...authProps}>
          <RouterProvider router={router} />
        </AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>,
  );
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('lazy routes', () => {
  it('renders the status fallback while a lazy chunk is still loading', () => {
    const NeverResolves = lazy(() => new Promise<{ default: ComponentType }>(() => {}));

    render(
      <Suspense fallback={<AuthLoading />}>
        <NeverResolves />
      </Suspense>,
    );

    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  it('loads the lazy login route after the chunk resolves', async () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'test-client-id');

    renderAt('/login', { initialUser: null });

    expect(
      await screen.findByRole('heading', { name: 'Sign in to delta-gim' }),
    ).toBeInTheDocument();
  });

  it('loads the lazy health route and its async content', async () => {
    const body = { status: 'ok', database: 'connected', uptime: 42, timestamp: '2026-01-01' };
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      ),
    );

    renderAt('/health', { initialUser: null });

    expect(await screen.findByRole('heading', { name: 'Backend health' })).toBeInTheDocument();
    expect(await screen.findByText('status: ok')).toBeInTheDocument();
  });

  it('loads the guarded member tree for an authenticated member', async () => {
    renderAt('/member', { initialUser: member });

    expect(await screen.findByText('Member routes land here.')).toBeInTheDocument();
  });

  it('does not redirect while the session is still bootstrapping', () => {
    renderAt('/member');

    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Sign in to delta-gim' })).toBeNull();
  });
});
