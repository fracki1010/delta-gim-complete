import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '../src/features/auth/types';
import { MemberLayout } from '../src/layouts/MemberLayout';
import { renderWithProviders } from './utils/renderWithProviders';

const member: AuthUser = {
  id: 'user-1',
  email: 'member@example.com',
  displayName: 'Member',
  avatarUrl: null,
  roles: ['member'],
  tenantId: 'tenant-1',
  status: 'active',
};

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

/** jsdom has no matchMedia; the stub fakes a desktop viewport for MUI queries. */
function stubDesktopViewport() {
  vi.stubGlobal(
    'matchMedia',
    (query: string): MediaQueryList =>
      ({
        matches: true,
        media: query,
        onchange: null,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        addListener: () => undefined,
        removeListener: () => undefined,
        dispatchEvent: () => false,
      }) as MediaQueryList,
  );
}

function renderMemberShell(initialPath = '/member/ayuda') {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      if (String(input).includes('/notifications')) {
        return Promise.resolve(json({ notifications: [], unreadCount: 0 }));
      }
      return Promise.resolve(json({}));
    }),
  );

  return renderWithProviders(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="/member" element={<MemberLayout />}>
          <Route path="ayuda" element={<div>contenido de ayuda</div>} />
          <Route path="mis-clases" element={<div>contenido de mis clases</div>} />
          <Route path="perfil" element={<div>contenido de perfil</div>} />
        </Route>
      </Routes>
    </MemoryRouter>,
    { initialUser: member },
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('MemberLayout top navigation', () => {
  it('renders the four destinations inside the app bar on desktop', async () => {
    stubDesktopViewport();
    renderMemberShell();

    const nav = screen.getByRole('navigation', { name: 'Destinos del socio' });
    expect(within(nav).getByRole('button', { name: 'Reservar' })).toBeInTheDocument();
    expect(within(nav).getByRole('button', { name: 'Mis Clases' })).toBeInTheDocument();
    expect(within(nav).getByRole('button', { name: 'Coach' })).toBeInTheDocument();
    expect(within(nav).getByRole('button', { name: 'Ayuda' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    // Perfil is reached from the account avatar, not from the tab row.
    expect(within(nav).queryByRole('button', { name: 'Perfil' })).toBeNull();

    // The navigation lives in the single app bar; there is no bottom bar.
    expect(screen.getAllByRole('navigation')).toHaveLength(1);
    expect(within(screen.getByRole('banner')).getByRole('navigation')).toBe(nav);
    expect(await screen.findByText('contenido de ayuda')).toBeInTheDocument();
  });

  it('moves the active state when a desktop destination is selected', async () => {
    stubDesktopViewport();
    const user = userEvent.setup();
    renderMemberShell();

    const nav = screen.getByRole('navigation', { name: 'Destinos del socio' });
    await user.click(within(nav).getByRole('button', { name: 'Mis Clases' }));

    expect(await screen.findByText('contenido de mis clases')).toBeInTheDocument();
    expect(within(nav).getByRole('button', { name: 'Mis Clases' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(nav).getByRole('button', { name: 'Ayuda' })).not.toHaveAttribute('aria-current');
  });

  it('renders the destinations in a scrollable second app-bar row on mobile', async () => {
    const user = userEvent.setup();
    renderMemberShell();

    const nav = screen.getByRole('navigation', { name: 'Destinos del socio' });
    // Same top nav on phones; there is no bottom navigation to fall back to.
    expect(within(screen.getByRole('banner')).getByRole('navigation')).toBe(nav);
    expect(screen.getAllByRole('navigation')).toHaveLength(1);
    expect(within(nav).getByRole('button', { name: 'Ayuda' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(nav).queryByRole('button', { name: 'Perfil' })).toBeNull();

    await user.click(within(nav).getByRole('button', { name: 'Mis Clases' }));

    expect(await screen.findByText('contenido de mis clases')).toBeInTheDocument();
    expect(within(nav).getByRole('button', { name: 'Mis Clases' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('reaches Perfil through the account avatar', async () => {
    stubDesktopViewport();
    const user = userEvent.setup();
    renderMemberShell();

    await user.click(screen.getByRole('button', { name: 'Menú de cuenta' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Perfil' }));

    expect(await screen.findByText('contenido de perfil')).toBeInTheDocument();
  });
});
