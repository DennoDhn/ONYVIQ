import { defineConfig } from 'vitest/config';

/** Needs a real PostgreSQL: TEST_DATABASE_URL points to a role that may create databases and roles. */
export default defineConfig({
  test: {
    include: ['server/test/**/*.test.ts'],
    environment: 'node',
    testTimeout: 20_000,
    hookTimeout: 30_000,
    maxWorkers: 4,
  },
});
