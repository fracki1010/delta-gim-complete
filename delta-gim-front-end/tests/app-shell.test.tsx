import { ThemeProvider } from '@mui/material/styles';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { routes } from '../src/app/router';
import { AuthProvider } from '../src/features/auth/context';
import { createQueryClient } from '../src/lib/query-client';
import { theme } from '../src/theme/theme';

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });

  return render(
    <ThemeProvider theme={theme} defaultMode="dark">
      <QueryClientProvider client={createQueryClient()}>
        <AuthProvider initialUser={null}>
          <RouterProvider router={router} />
        </AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>,
  );
}

describe('app shell', () => {
  it('redirects the root to the login screen for guests', async () => {
    renderAt('/');

    expect(
      await screen.findByRole('heading', { name: 'Iniciar sesión en delta-gim' }),
    ).toBeInTheDocument();
  });

  it('does not render the staff area for an unauthorized session', () => {
    renderAt('/staff');

    expect(screen.queryByText('Staff routes land here.')).toBeNull();
  });

  it('renders the not-found placeholder for an unknown route', async () => {
    renderAt('/does-not-exist');

    expect(await screen.findByText('Esta ruta no existe.')).toBeInTheDocument();
  });
});
