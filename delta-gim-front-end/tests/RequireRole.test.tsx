import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { RequireRole } from '../src/components/auth/RequireRole';
import { AuthProvider } from '../src/features/auth/context';
import type { AuthUser, Role } from '../src/features/auth/types';

function renderWithRole(role: Role | null, allow: readonly Role[]) {
  const user: AuthUser | null = role
    ? {
        id: 'user-1',
        email: 'test@example.com',
        displayName: 'Test User',
        avatarUrl: null,
        roles: [role],
        tenantId: 'tenant-1',
        status: 'active',
      }
    : null;

  return render(
    <AuthProvider initialUser={user}>
      <MemoryRouter initialEntries={['/protected']}>
        <Routes>
          <Route path="/" element={<div>home-fallback</div>} />
          <Route path="/login" element={<div>login-page</div>} />
          <Route
            path="/protected"
            element={
              <RequireRole allow={allow}>
                <div>protected-content</div>
              </RequireRole>
            }
          />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
}

describe('RequireRole', () => {
  it('renders protected content when the session holds an allowed role', () => {
    renderWithRole('admin', ['admin']);

    expect(screen.getByText('protected-content')).toBeInTheDocument();
    expect(screen.queryByText('home-fallback')).toBeNull();
  });

  it('redirects to the fallback route when the role is not allowed', () => {
    renderWithRole('member', ['admin']);

    expect(screen.queryByText('protected-content')).toBeNull();
    expect(screen.getByText('home-fallback')).toBeInTheDocument();
  });

  it('redirects guests to the login page', () => {
    renderWithRole(null, ['member']);

    expect(screen.queryByText('protected-content')).toBeNull();
    expect(screen.getByText('login-page')).toBeInTheDocument();
  });

  it('lets super_admin through a tenant role gate', () => {
    renderWithRole('super_admin', ['member']);

    expect(screen.getByText('protected-content')).toBeInTheDocument();
  });
});
