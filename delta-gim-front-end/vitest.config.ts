import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  resolve: {
    // `vite-plugin-pwa` is a build plugin, so its virtual module has no
    // resolver under Vitest. Point it at a no-op stub; update-behaviour suites
    // override it with `vi.mock`.
    alias: {
      'virtual:pwa-register/react': fileURLToPath(
        new URL('./tests/mocks/pwa-register-react.ts', import.meta.url),
      ),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['tests/**/*.test.{ts,tsx}'],
    setupFiles: ['tests/setup.ts'],
    // Vitest 5 spells `forbidOnly` as the inverse `allowOnly`. Disabling it
    // everywhere (including local runs) makes a committed `.only` fail instead
    // of silently shrinking the suite.
    allowOnly: false,
    // Router suites mount the lazy route tree; under parallel jsdom workers a
    // cold chunk can exceed the 5 s default without indicating a real failure.
    testTimeout: 15_000,
  },
});
