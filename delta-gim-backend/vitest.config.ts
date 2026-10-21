import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    setupFiles: ['tests/setup.ts'],
    // Each suite boots its own mongodb-memory-server; running files
    // sequentially keeps the concurrent WiredTiger disk footprint bounded.
    fileParallelism: false,
    // mongodb-memory-server downloads its binary on first run.
    hookTimeout: 120_000,
    testTimeout: 30_000,
  },
});
