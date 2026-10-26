import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { AuthUser } from '../src/features/auth/types';
import { HelpPage } from '../src/features/help/pages/HelpPage';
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

describe('HelpPage', () => {
  it('lists the frequently asked questions', () => {
    renderWithProviders(<HelpPage />, { initialUser: member });

    expect(screen.getByRole('heading', { name: 'Ayuda' })).toBeInTheDocument();
    expect(screen.getByText('¿Cómo reservo una clase?')).toBeInTheDocument();
    expect(screen.getByText('¿Cómo funcionan los pases y créditos?')).toBeInTheDocument();
    expect(screen.getByText('¿Cómo funciona la lista de espera?')).toBeInTheDocument();
    expect(screen.getByText('¿Cómo cancelo una reserva?')).toBeInTheDocument();
    expect(screen.getByText('¿Qué pasa si no puedo ir?')).toBeInTheDocument();
  });

  it('reveals the answer when a question is expanded', async () => {
    const user = userEvent.setup();
    renderWithProviders(<HelpPage />, { initialUser: member });

    await user.click(screen.getByRole('button', { name: '¿Cómo reservo una clase?' }));

    expect(await screen.findByText(/Entrá a Reservar/)).toBeVisible();
  });

  it('exposes the WhatsApp support action', () => {
    renderWithProviders(<HelpPage />, { initialUser: member });

    const support = screen.getByRole('link', { name: /WhatsApp/ });
    expect(support).toHaveAttribute('href', 'https://wa.me/');
  });
});
