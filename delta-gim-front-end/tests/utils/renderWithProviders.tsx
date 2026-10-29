import type { ReactNode } from 'react';
import { ThemeProvider } from '@mui/material/styles';
import { QueryClientProvider } from '@tanstack/react-query';
import type { QueryClient } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { AuthProvider } from '../../src/features/auth/context';
import type { AuthUser } from '../../src/features/auth/types';
import { createQueryClient } from '../../src/lib/query-client';
import { theme } from '../../src/theme/theme';

export interface RenderWithProvidersOptions {
  readonly initialUser?: AuthUser | null;
  readonly queryClient?: QueryClient;
}

/** Mount UI inside the app's theme, query, and auth providers. */
export function renderWithProviders(ui: ReactNode, options: RenderWithProvidersOptions = {}) {
  const { initialUser = null, queryClient = createQueryClient() } = options;

  return {
    queryClient,
    ...render(
      <ThemeProvider theme={theme} defaultMode="dark">
        <QueryClientProvider client={queryClient}>
          <AuthProvider initialUser={initialUser}>{ui}</AuthProvider>
        </QueryClientProvider>
      </ThemeProvider>,
    ),
  };
}

/**
 * Same providers plus a memory router, for components that navigate (the
 * greeting pill, the profile logout) but are tested outside the route tree.
 */
export function renderWithRouter(ui: ReactNode, options: RenderWithProvidersOptions = {}) {
  return renderWithProviders(<MemoryRouter>{ui}</MemoryRouter>, options);
}
