import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['tests/**/*.test.{ts,tsx}'],
    setupFiles: ['tests/setup.ts'],
    // Router suites mount the lazy route tree; under parallel jsdom workers a
    // cold chunk can exceed the 5 s default without indicating a real failure.
    testTimeout: 15_000,
  },
});
