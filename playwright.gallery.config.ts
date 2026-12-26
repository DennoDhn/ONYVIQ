import { defineConfig, devices } from '@playwright/test';

/** Pictures of all main views with invented people, for comparing one version with another. Not a test, not part of the CI. */
export default defineConfig({
  testDir: 'tests/gallery',
  timeout: 240_000,
  workers: 1,
  reporter: 'list',
  use: { ...devices['Desktop Chrome'], baseURL: 'http://localhost:4180/', trace: 'off', serviceWorkers: 'block', actionTimeout: 4000 },
  webServer: { command: 'node scripts/dev-live.mjs --e2e', url: 'http://localhost:4180/readyz', reuseExistingServer: false, timeout: 20_000 },
});
