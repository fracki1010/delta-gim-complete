import { ThemeProvider } from '@mui/material/styles';
import { render, screen } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErrorBoundary, RouteErrorBoundary } from '../src/app/ErrorBoundary';
import {
  CHUNK_RELOAD_GUARD_KEY,
  CHUNK_RELOAD_WINDOW_MS,
  attemptChunkReload,
  installChunkReloadGuard,
  isChunkLoadFailure,
} from '../src/lib/chunk-reload';
import type { ChunkGuardStorage } from '../src/lib/chunk-reload';
import { theme } from '../src/theme/theme';

function Boom(): never {
  throw new Error('boom');
}

class MemoryStorage implements ChunkGuardStorage {
  private readonly values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }

  has(key: string): boolean {
    return this.values.has(key);
  }
}

function silenceReactError(): ReturnType<typeof vi.spyOn> {
  return vi.spyOn(console, 'error').mockImplementation(() => {});
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ErrorBoundary', () => {
  it('renders the Spanish fallback instead of a blank page when a child throws', () => {
    const consoleError = silenceReactError();

    render(
      <ThemeProvider theme={theme} defaultMode="dark">
        <ErrorBoundary>
          <Boom />
        </ErrorBoundary>
      </ThemeProvider>,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Algo salió mal');
    expect(screen.getByRole('button', { name: 'Recargar' })).toBeInTheDocument();
    expect(consoleError).toHaveBeenCalled();

    consoleError.mockRestore();
  });

  it('renders the route error element when a route component throws', async () => {
    const consoleError = silenceReactError();
    const router = createMemoryRouter(
      [{ path: '/', element: <Boom />, errorElement: <RouteErrorBoundary /> }],
      { initialEntries: ['/'] },
    );

    render(
      <ThemeProvider theme={theme} defaultMode="dark">
        <RouterProvider router={router} />
      </ThemeProvider>,
    );

    expect(await screen.findByText('Algo salió mal')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Recargar' })).toBeInTheDocument();

    consoleError.mockRestore();
  });
});

describe('chunk reload guard', () => {
  it('recognizes dynamic import failures only', () => {
    expect(isChunkLoadFailure(new TypeError('Failed to fetch dynamically imported module'))).toBe(
      true,
    );
    expect(isChunkLoadFailure(new Error('ChunkLoadError: Loading chunk 42 failed'))).toBe(true);
    expect(isChunkLoadFailure(new Error('plain render error'))).toBe(false);
    expect(isChunkLoadFailure(undefined)).toBe(false);
  });

  it('reloads once for a vite:preloadError until the guard window expires', () => {
    const storage = new MemoryStorage();
    let now = 1_000;
    const reload = vi.fn();
    const dispose = installChunkReloadGuard({
      storage,
      reload,
      now: () => now,
      target: window,
    });

    const first = new Event('vite:preloadError', { cancelable: true });
    window.dispatchEvent(first);

    expect(reload).toHaveBeenCalledTimes(1);
    expect(first.defaultPrevented).toBe(true);
    expect(storage.has(CHUNK_RELOAD_GUARD_KEY)).toBe(true);

    now += 500;
    window.dispatchEvent(new Event('vite:preloadError', { cancelable: true }));
    expect(reload).toHaveBeenCalledTimes(1);

    now += CHUNK_RELOAD_WINDOW_MS;
    window.dispatchEvent(new Event('vite:preloadError', { cancelable: true }));
    expect(reload).toHaveBeenCalledTimes(2);

    dispose();
  });

  it('reloads on an unhandled chunk rejection but ignores other rejections', () => {
    const storage = new MemoryStorage();
    const reload = vi.fn();
    const dispose = installChunkReloadGuard({
      storage,
      reload,
      now: () => 1_000,
      target: window,
    });

    const unrelated = new Event('unhandledrejection', { cancelable: true });
    Object.defineProperty(unrelated, 'reason', { value: new Error('not a chunk') });
    window.dispatchEvent(unrelated);
    expect(reload).not.toHaveBeenCalled();

    const chunkFailure = new Event('unhandledrejection', { cancelable: true });
    Object.defineProperty(chunkFailure, 'reason', {
      value: new TypeError('Failed to fetch dynamically imported module: /assets/page.js'),
    });
    window.dispatchEvent(chunkFailure);

    expect(chunkFailure.defaultPrevented).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);

    dispose();
  });

  it('reloads without storage rather than failing silently', () => {
    const reload = vi.fn();

    expect(attemptChunkReload({ storage: null, reload })).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
