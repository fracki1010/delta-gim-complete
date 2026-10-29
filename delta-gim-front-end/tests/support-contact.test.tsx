import { ThemeProvider } from '@mui/material/styles';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WhatsAppBanner } from '../src/features/booking/components/WhatsAppBanner';
import { whatsAppLink } from '../src/lib/whatsapp';
import { theme } from '../src/theme/theme';

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));

vi.mock('../src/lib/api-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/api-client')>();
  return { ...actual, apiFetch };
});

const WAIT = { timeout: 5_000 } as const;

function stubSettings(whatsappNumber: string | null): void {
  apiFetch.mockResolvedValue({
    settings: { whatsappNumber, supportHours: 'Lunes a viernes de 8 a 22 h' },
  });
}

function renderBanner() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <ThemeProvider theme={theme} defaultMode="dark">
      <QueryClientProvider client={queryClient}>
        <WhatsAppBanner />
      </QueryClientProvider>
    </ThemeProvider>,
  );
}

beforeEach(() => {
  apiFetch.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('WhatsAppBanner', () => {
  it('builds a wa.me deep link from the configured number', async () => {
    stubSettings('+5491112345678');
    renderBanner();

    const link = await screen.findByRole('link', { name: /Necesitas ayuda/ }, WAIT);
    const href = link.getAttribute('href') ?? '';

    expect(href.startsWith('https://wa.me/5491112345678?text=')).toBe(true);
    expect(href).not.toContain('+');
  });

  it('stays hidden when the tenant has no number', async () => {
    stubSettings(null);
    renderBanner();

    await waitFor(() => expect(apiFetch).toHaveBeenCalledWith('/settings'));
    expect(screen.queryByRole('link', { name: /Necesitas ayuda/ })).toBeNull();
  });
});

describe('whatsAppLink', () => {
  it('strips formatting and keeps only digits in the path', () => {
    expect(whatsAppLink('+54 9 11 1234-5678')).toBe('https://wa.me/5491112345678');
  });

  it('URL-encodes the optional prefilled message', () => {
    expect(whatsAppLink('+54 9 11 1234-5678', 'Hola equipo!')).toBe(
      'https://wa.me/5491112345678?text=Hola%20equipo!',
    );
  });
});
