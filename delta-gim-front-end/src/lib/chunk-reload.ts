/**
 * Recovery path for stale-lazy-chunk failures.
 *
 * After a deploy the running tab may still reference chunk hashes that no
 * longer exist. Vite dispatches `vite:preloadError` (and the browser rejects the
 * dynamic import), which normally unmounts the tree and leaves a white screen.
 * Reloading the document fetches the new index and chunk graph.
 *
 * A `sessionStorage` timestamp prevents a reload loop when the deployment is
 * broken: within {@link CHUNK_RELOAD_WINDOW_MS} only one reload is attempted.
 * The guard clears itself after a successful boot window so a later, unrelated
 * stale chunk can still recover.
 */

/** Session key holding the timestamp of the last automatic reload. */
export const CHUNK_RELOAD_GUARD_KEY = 'dg:chunk-reload-at';

/** Minimum time between automatic chunk-failure reloads. */
export const CHUNK_RELOAD_WINDOW_MS = 15_000;

/** Messages emitted by browsers/Vite when a dynamic import cannot be loaded. */
const CHUNK_FAILURE_PATTERN =
  /dynamically imported module|importing a module script failed|chunkloaderror|loading chunk|failed to fetch dynamically/i;

/** Minimal storage surface, so tests can inject a fake without jsdom storage. */
export interface ChunkGuardStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface ChunkGuardOptions {
  /** Storage used for loop protection. Defaults to `sessionStorage`. */
  readonly storage?: ChunkGuardStorage | null;
  /** Reload action. Defaults to `window.location.reload`. */
  readonly reload?: () => void;
  /** Clock used for the guard window. Defaults to `Date.now`. */
  readonly now?: () => number;
}

function resolveStorage(storage?: ChunkGuardStorage | null): ChunkGuardStorage | null {
  if (storage !== undefined) {
    return storage;
  }

  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    // Storage can throw in privacy modes; reloads still work without it.
    return null;
  }
}

/** True when an error/rejection reason looks like a failed lazy chunk load. */
export function isChunkLoadFailure(reason: unknown): boolean {
  if (reason === null || reason === undefined) {
    return false;
  }

  const message = reason instanceof Error ? `${reason.name}: ${reason.message}` : String(reason);
  return CHUNK_FAILURE_PATTERN.test(message);
}

/**
 * Reload once for a chunk failure, unless a reload already happened inside the
 * guard window. Returns whether a reload was triggered.
 */
export function attemptChunkReload(options: ChunkGuardOptions = {}): boolean {
  const reload = options.reload ?? (() => window.location.reload());
  const now = options.now ?? Date.now;
  const storage = resolveStorage(options.storage);
  const timestamp = now();

  if (storage) {
    try {
      const previous = Number(storage.getItem(CHUNK_RELOAD_GUARD_KEY) ?? '');
      if (
        Number.isFinite(previous) &&
        previous > 0 &&
        timestamp - previous < CHUNK_RELOAD_WINDOW_MS
      ) {
        return false;
      }
      storage.setItem(CHUNK_RELOAD_GUARD_KEY, String(timestamp));
    } catch {
      // If persistence fails the reload below is still the better outcome.
    }
  }

  reload();
  return true;
}

/** Remove the loop guard immediately. */
export function clearChunkReloadGuard(
  options: { readonly storage?: ChunkGuardStorage | null } = {},
): void {
  const storage = resolveStorage(options.storage);
  if (!storage) {
    return;
  }

  try {
    storage.removeItem(CHUNK_RELOAD_GUARD_KEY);
  } catch {
    // Nothing else to clear when storage is unavailable.
  }
}

/**
 * Clear the guard after a successful boot. The removal is delayed by one guard
 * window: a deployment that is still broken keeps reloading during that window
 * only once, then falls back to the error screen instead of looping.
 */
export function scheduleChunkReloadGuardClear(
  options: { readonly storage?: ChunkGuardStorage | null; readonly delayMs?: number } = {},
): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }

  const delay = options.delayMs ?? CHUNK_RELOAD_WINDOW_MS;
  const timer = window.setTimeout(() => clearChunkReloadGuard(options), delay);
  return () => window.clearTimeout(timer);
}

export interface InstallChunkReloadGuardOptions extends ChunkGuardOptions {
  /** Event target. Defaults to `window`; tests may pass a fake. */
  readonly target?: Window;
}

/**
 * Install the global listeners that recover from stale lazy chunks. Returns a
 * disposer, mirroring the effect convention used across the app.
 */
export function installChunkReloadGuard(options: InstallChunkReloadGuardOptions = {}): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }

  const target = options.target ?? window;

  const onPreloadError = (event: Event) => {
    // Vite logs the error unless the handler cancels it; the reload recovers.
    event.preventDefault();
    attemptChunkReload(options);
  };

  const onUnhandledRejection = (event: PromiseRejectionEvent) => {
    if (!isChunkLoadFailure(event.reason)) {
      return;
    }
    event.preventDefault();
    attemptChunkReload(options);
  };

  target.addEventListener('vite:preloadError', onPreloadError);
  target.addEventListener('unhandledrejection', onUnhandledRejection as EventListener);

  return () => {
    target.removeEventListener('vite:preloadError', onPreloadError);
    target.removeEventListener('unhandledrejection', onUnhandledRejection as EventListener);
  };
}
