import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { AuthUser } from '../src/features/auth/types';
import { HelpPage } from '../src/features/help/pages/HelpPage';
import { renderWithRouter } from './utils/renderWithProviders';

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

  it('exposes the WhatsApp support action and the support hours', () => {
    renderWithRouter(<HelpPage />, { initialUser: member });

    const support = screen.getByRole('link', { name: /WhatsApp/ });
    expect(support).toHaveAttribute('href', 'https://wa.me/');
    expect(screen.getByText(/Horario de atención/)).toBeInTheDocument();
  });
});
