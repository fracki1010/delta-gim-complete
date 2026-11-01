import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    setupFiles: ['tests/setup.ts'],
    // Vitest 5 spells `forbidOnly` as the inverse `allowOnly`. Disabling it
    // everywhere (including local runs) makes a committed `.only` fail instead
    // of silently shrinking the suite.
    allowOnly: false,
    // Each suite boots its own mongodb-memory-server; running files
    // sequentially keeps the concurrent WiredTiger disk footprint bounded.
    fileParallelism: false,
    // mongodb-memory-server downloads its binary on first run.
    hookTimeout: 120_000,
    testTimeout: 30_000,
  },
});
