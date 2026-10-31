import { ThemeProvider } from '@mui/material/styles';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PwaUpdatePrompt } from '../src/components/pwa/PwaUpdatePrompt';
import { theme } from '../src/theme/theme';

const mockState = vi.hoisted(() => ({
  initialNeedRefresh: true,
  updateServiceWorker: vi.fn(),
}));

vi.mock('virtual:pwa-register/react', async () => {
  const React = await import('react');
  return {
    useRegisterSW: () => {
      const [needRefresh, setNeedRefresh] = React.useState(mockState.initialNeedRefresh);
      return {
        needRefresh: [needRefresh, setNeedRefresh],
        offlineReady: [false, () => undefined],
        updateServiceWorker: mockState.updateServiceWorker,
      };
    },
  };
});

function renderPrompt() {
  return render(
    <ThemeProvider theme={theme} defaultMode="dark">
      <PwaUpdatePrompt />
    </ThemeProvider>,
  );
}

beforeEach(() => {
  mockState.initialNeedRefresh = true;
  mockState.updateServiceWorker.mockReset();
  mockState.updateServiceWorker.mockResolvedValue(undefined);
});

describe('PwaUpdatePrompt', () => {
  it('announces the new version and reloads through the service worker', async () => {
    const user = userEvent.setup();
    renderPrompt();

    expect(screen.getByRole('status')).toHaveTextContent('Hay una nueva versión disponible.');

    await user.click(screen.getByRole('button', { name: 'Actualizar' }));

    expect(mockState.updateServiceWorker).toHaveBeenCalledWith(true);
  });

  it('dismisses the prompt without reloading', async () => {
    const user = userEvent.setup();
    renderPrompt();

    await user.click(screen.getByRole('button', { name: 'Ahora no' }));

    await waitFor(() =>
      expect(screen.queryByText('Hay una nueva versión disponible.')).not.toBeInTheDocument(),
    );
    expect(mockState.updateServiceWorker).not.toHaveBeenCalled();
  });

  it('renders nothing when the running build is up to date', () => {
    mockState.initialNeedRefresh = false;
    renderPrompt();

    expect(screen.queryByText('Hay una nueva versión disponible.')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Actualizar' })).not.toBeInTheDocument();
  });
});
