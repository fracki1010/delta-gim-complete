/**
 * Test stub for `virtual:pwa-register/react`. Vitest does not run the
 * `vite-plugin-pwa` build plugin, so the virtual module is aliased here (see
 * `vitest.config.ts`) to keep suites that mount the app providers resolvable.
 * Suites that exercise update behaviour mock the module themselves.
 */
export function useRegisterSW(): {
  needRefresh: [boolean, (value: boolean) => void];
  offlineReady: [boolean, (value: boolean) => void];
  updateServiceWorker: (reloadPage?: boolean) => Promise<void>;
} {
  return {
    needRefresh: [false, () => undefined],
    offlineReady: [false, () => undefined],
    updateServiceWorker: async () => undefined,
  };
}
