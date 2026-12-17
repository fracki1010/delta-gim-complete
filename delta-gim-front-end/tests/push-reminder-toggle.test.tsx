import { ThemeProvider } from '@mui/material/styles';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PushReminderToggle } from '../src/features/push/components/PushReminderToggle';
import * as api from '../src/features/push/api';
import * as push from '../src/features/push/push';
import { theme } from '../src/theme/theme';

vi.mock('../src/features/push/api', () => ({
  getPushConfig: vi.fn(),
  saveSubscription: vi.fn(),
  deleteSubscription: vi.fn(),
}));

vi.mock('../src/features/push/push', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/features/push/push')>();
  return {
    ...actual,
    isPushSupported: vi.fn(),
    currentPushSubscription: vi.fn(),
    enablePush: vi.fn(),
    disablePush: vi.fn(),
  };
});

function renderToggle() {
  return render(
    <ThemeProvider theme={theme}>
      <PushReminderToggle />
    </ThemeProvider>,
  );
}

describe('PushReminderToggle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('stays hidden when the browser cannot do push', async () => {
    vi.mocked(push.isPushSupported).mockReturnValue(false);

    const { container } = renderToggle();

    await waitFor(() => expect(api.getPushConfig).not.toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it('stays hidden when the server has no VAPID key', async () => {
    vi.mocked(push.isPushSupported).mockReturnValue(true);
    vi.mocked(api.getPushConfig).mockResolvedValue({ publicKey: null });

    const { container } = renderToggle();

    await waitFor(() => expect(api.getPushConfig).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it('subscribes the device when the member switches it on', async () => {
    vi.mocked(push.isPushSupported).mockReturnValue(true);
    vi.mocked(api.getPushConfig).mockResolvedValue({ publicKey: 'BKey' });
    vi.mocked(push.currentPushSubscription).mockResolvedValue(null);
    vi.mocked(push.enablePush).mockResolvedValue(true);

    renderToggle();
    const toggle = await screen.findByRole('switch', { name: /avisar en este dispositivo/i });
    expect(toggle).not.toBeChecked();

    await userEvent.click(toggle);

    await waitFor(() => expect(push.enablePush).toHaveBeenCalledWith('BKey'));
    await waitFor(() => expect(toggle).toBeChecked());
  });

  it('removes the subscription when the member switches it off', async () => {
    vi.mocked(push.isPushSupported).mockReturnValue(true);
    vi.mocked(api.getPushConfig).mockResolvedValue({ publicKey: 'BKey' });
    vi.mocked(push.currentPushSubscription).mockResolvedValue({
      endpoint: 'https://push.test/device',
    } as PushSubscription);
    vi.mocked(push.disablePush).mockResolvedValue(undefined);

    renderToggle();
    const toggle = await screen.findByRole('switch', { name: /avisar en este dispositivo/i });
    expect(toggle).toBeChecked();

    await userEvent.click(toggle);

    await waitFor(() => expect(push.disablePush).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(toggle).not.toBeChecked());
  });
});
