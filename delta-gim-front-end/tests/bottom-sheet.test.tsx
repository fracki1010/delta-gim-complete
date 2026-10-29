import { ThemeProvider } from '@mui/material/styles';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { BottomSheet } from '../src/components/ui/BottomSheet';
import { theme } from '../src/theme/theme';

function renderSheet(
  overrides: Partial<Parameters<typeof BottomSheet>[0]> = {},
  onClose = vi.fn(),
) {
  render(
    <ThemeProvider theme={theme} defaultMode="dark">
      <BottomSheet open title="Editar sesión" onClose={onClose} {...overrides}>
        <p>Contenido del panel</p>
      </BottomSheet>
    </ThemeProvider>,
  );

  return onClose;
}

describe('BottomSheet', () => {
  it('exposes dialog semantics and names the panel with its title', async () => {
    renderSheet();

    const dialog = await screen.findByRole('dialog', { name: 'Editar sesión' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAttribute('aria-labelledby');
    expect(within(dialog).getByText('Contenido del panel')).toBeInTheDocument();
  });

  it('closes from the header close icon', async () => {
    const user = userEvent.setup();
    const onClose = renderSheet();

    const dialog = await screen.findByRole('dialog', { name: 'Editar sesión' });
    await user.click(within(dialog).getByRole('button', { name: 'Cerrar panel' }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes on Escape', async () => {
    const user = userEvent.setup();
    const onClose = renderSheet();

    await screen.findByRole('dialog', { name: 'Editar sesión' });
    await user.keyboard('{Escape}');

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it('keeps the close path inert while an action is running', async () => {
    const user = userEvent.setup();
    const onClose = renderSheet({ closeDisabled: true });

    const dialog = await screen.findByRole('dialog', { name: 'Editar sesión' });
    expect(within(dialog).getByRole('button', { name: 'Cerrar panel' })).toBeDisabled();
    await user.keyboard('{Escape}');

    expect(onClose).not.toHaveBeenCalled();
  });

  it('renders caller-owned footer actions below the body', async () => {
    const onClose = vi.fn();
    render(
      <ThemeProvider theme={theme} defaultMode="dark">
        <BottomSheet
          open
          title="Confirmar"
          onClose={onClose}
          footer={<button type="button">Confirmar cambio</button>}
        >
          <p>Descripción</p>
        </BottomSheet>
      </ThemeProvider>,
    );

    const dialog = await screen.findByRole('dialog', { name: 'Confirmar' });
    expect(within(dialog).getByRole('button', { name: 'Confirmar cambio' })).toBeInTheDocument();
  });
});
