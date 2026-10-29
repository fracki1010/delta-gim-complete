import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '../src/features/auth/types';
import { HelpPage } from '../src/features/help/pages/HelpPage';
import { renderWithRouter } from './utils/renderWithProviders';

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));

vi.mock('../src/lib/api-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/api-client')>();
  return { ...actual, apiFetch };
});

const settings = {
  whatsappNumber: '+5491112345678',
  supportHours: 'Lunes a viernes de 8 a 22 h',
};

beforeEach(() => {
  apiFetch.mockReset();
  apiFetch.mockResolvedValue({ settings });
});

const member: AuthUser = {
  id: 'user-1',
  email: 'member@example.com',
  displayName: 'Member',
  avatarUrl: null,
  roles: ['member'],
  tenantId: 'tenant-1',
  status: 'active',
};

describe('HelpPage', () => {
  it('lists the frequently asked questions', () => {
    renderWithRouter(<HelpPage />, { initialUser: member });

    expect(screen.getByRole('heading', { name: 'Ayuda' })).toBeInTheDocument();
    expect(screen.getByText('¿Cómo reservo una clase?')).toBeInTheDocument();
    expect(screen.getByText('¿Cómo funcionan los pases y créditos?')).toBeInTheDocument();
    expect(screen.getByText('¿Cómo funciona la lista de espera?')).toBeInTheDocument();
    expect(screen.getByText('¿Cómo cancelo una reserva?')).toBeInTheDocument();
    expect(screen.getByText('¿Qué pasa si no puedo ir?')).toBeInTheDocument();
  });

  it('groups the answers into the three help sections', () => {
    renderWithRouter(<HelpPage />, { initialUser: member });

    expect(screen.getByRole('heading', { level: 2, name: 'Reservas' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Cuenta y pases' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'En el gimnasio' })).toBeInTheDocument();
    expect(screen.getByText('¿Dónde veo mi QR de socio?')).toBeInTheDocument();
    expect(screen.getByText('¿Cómo actualizo mis datos?')).toBeInTheDocument();
  });

  it('opens with the three first steps', () => {
    renderWithRouter(<HelpPage />, { initialUser: member });

    expect(screen.getByRole('heading', { level: 2, name: 'Primeros pasos' })).toBeInTheDocument();
    expect(screen.getByText('Entrá con tu cuenta')).toBeInTheDocument();
    expect(screen.getByText('Reservá una clase')).toBeInTheDocument();
    expect(screen.getByText('Mostrá tu QR al llegar')).toBeInTheDocument();
  });

  it('reveals the answer when a question is expanded', async () => {
    const user = userEvent.setup();
    renderWithRouter(<HelpPage />, { initialUser: member });

    await user.click(screen.getByRole('button', { name: '¿Cómo reservo una clase?' }));

    expect(await screen.findByText(/Entrá a Reservar/)).toBeVisible();
  });

  it('links the credits answer to the profile tab', async () => {
    const user = userEvent.setup();
    renderWithRouter(<HelpPage />, { initialUser: member });

    await user.click(
      screen.getByRole('button', { name: '¿Dónde veo mis créditos y movimientos?' }),
    );

    expect(await screen.findByRole('link', { name: 'Ver mis créditos' })).toHaveAttribute(
      'href',
      '/member/perfil',
    );
  });

  it('shows the configured WhatsApp number and support hours', async () => {
    renderWithRouter(<HelpPage />, { initialUser: member });

    const support = await screen.findByRole('link', { name: /WhatsApp/ });
    expect(support).toHaveAttribute('href', expect.stringContaining('https://wa.me/5491112345678'));
    expect(await screen.findByText(/Lunes a viernes de 8 a 22 h/)).toBeInTheDocument();
  });

  it('explains that WhatsApp is not configured yet instead of inventing a number', async () => {
    apiFetch.mockResolvedValueOnce({
      settings: { whatsappNumber: null, supportHours: null },
    });

    renderWithRouter(<HelpPage />, { initialUser: member });

    expect(await screen.findByText('Todavía no hay un WhatsApp configurado.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /WhatsApp/ })).toBeNull();
    expect(await screen.findByText(/Todavía no hay un horario configurado/)).toBeInTheDocument();
  });
});
