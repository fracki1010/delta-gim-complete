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

describe('MemberLayout navigation', () => {
  it('renders the five destinations in the app bar on desktop', async () => {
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
    expect(within(nav).getByRole('button', { name: 'Perfil' })).toBeInTheDocument();

    // The bottom bar is mobile-only, so the desktop shell keeps a single nav.
    expect(screen.getAllByRole('navigation')).toHaveLength(1);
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

  it('keeps the bottom navigation when the viewport is mobile', async () => {
    renderMemberShell();

    expect(screen.queryByRole('navigation', { name: 'Destinos del socio' })).toBeNull();
    const bottomNav = screen.getByRole('navigation');
    expect(bottomNav).toBeInTheDocument();

    // Phones expose four destinations; Perfil lives behind the avatar.
    expect(within(bottomNav).getByRole('button', { name: 'Reservar' })).toBeInTheDocument();
    expect(within(bottomNav).getByRole('button', { name: 'Mis Clases' })).toBeInTheDocument();
    expect(within(bottomNav).getByRole('button', { name: 'Coach' })).toBeInTheDocument();
    expect(within(bottomNav).getByRole('button', { name: 'Ayuda' })).toHaveClass('Mui-selected');
    expect(within(bottomNav).queryByRole('button', { name: 'Perfil' })).toBeNull();
    expect(await screen.findByText('contenido de ayuda')).toBeInTheDocument();
  });

  it('leaves the bottom navigation without a selected action on Perfil', async () => {
    renderMemberShell('/member/perfil');

    const bottomNav = screen.getByRole('navigation');
    expect(within(bottomNav).queryByRole('button', { name: 'Perfil' })).toBeNull();
    expect(bottomNav.querySelector('.Mui-selected')).toBeNull();
    expect(await screen.findByText('contenido de perfil')).toBeInTheDocument();
  });

  it('reaches Perfil through the account avatar', async () => {
    stubDesktopViewport();
    const user = userEvent.setup();
    renderMemberShell();

    await user.click(screen.getByRole('button', { name: 'Ir a mi perfil' }));

    expect(await screen.findByText('contenido de perfil')).toBeInTheDocument();
  });
});
