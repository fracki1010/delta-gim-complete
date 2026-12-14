import { ThemeProvider } from '@mui/material/styles';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { SessionRule } from '../src/features/sessions/types';
import { RuleEditDialog } from '../src/features/staff/components/RuleEditDialog';
import { theme } from '../src/theme/theme';

const rule: SessionRule = {
  id: 'rule-1',
  activityId: 'act-1',
  coachId: null,
  weekdays: [1],
  startTime: '09:15',
  durationMinutes: 60,
  capacity: 10,
  timezone: 'America/Argentina/Buenos_Aires',
  startsOn: '2026-12-01',
  endsOn: null,
  isActive: true,
} as SessionRule;

function renderDialog(onSubmit = vi.fn()) {
  render(
    <ThemeProvider theme={theme}>
      <RuleEditDialog
        open
        rule={rule}
        activityName="Funcional"
        coaches={[{ id: 'coach-1', label: 'Coach A' }]}
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />
    </ThemeProvider>,
  );
  return onSubmit;
}

describe('RuleEditDialog', () => {
  it('sends only the fields that changed', async () => {
    const onSubmit = renderDialog();
    const user = userEvent.setup();

    const capacity = screen.getByLabelText('Capacidad');
    await user.clear(capacity);
    await user.type(capacity, '12');
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(onSubmit).toHaveBeenCalledWith({ capacity: 12 });
  });

  it('warns about cancellations when the time changes', async () => {
    renderDialog();
    expect(screen.queryByText(/cancela las clases futuras/)).not.toBeInTheDocument();

    const time = screen.getByLabelText('Hora de inicio');
    await userEvent.setup().type(time, '10:00');

    expect(screen.getByText(/cancela las clases futuras/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cambiar hora' })).toBeInTheDocument();
  });

  it('blocks capacity below 1 without calling onSubmit', async () => {
    const onSubmit = renderDialog();
    const user = userEvent.setup();

    const capacity = screen.getByLabelText('Capacidad');
    await user.clear(capacity);
    await user.type(capacity, '0');
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText('Debe ser un entero de 1 o más')).toBeInTheDocument();
  });

  it('sends the coach as null when unassigned', async () => {
    const onSubmit = vi.fn();
    render(
      <ThemeProvider theme={theme}>
        <RuleEditDialog
          open
          rule={{ ...rule, coachId: 'coach-1' }}
          activityName="Funcional"
          coaches={[{ id: 'coach-1', label: 'Coach A' }]}
          onClose={vi.fn()}
          onSubmit={onSubmit}
        />
      </ThemeProvider>,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole('combobox', { name: 'Coach' }));
    await user.click(await screen.findByRole('option', { name: 'Sin asignar' }));
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(onSubmit).toHaveBeenCalledWith({ coachId: null });
  });
});
