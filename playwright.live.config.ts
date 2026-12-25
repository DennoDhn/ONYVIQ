import { defineConfig, devices } from '@playwright/test';

/** Browser tests of the live app against the real server and a real PostgreSQL. */
const port = 4180;
export default defineConfig({
  testDir: 'tests/live',
  timeout: 60_000,
  fullyParallel: true,
  workers: 4,
  retries: 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: `http://localhost:${port}/`, actionTimeout: 10_000, trace: 'off', serviceWorkers: 'block' },
  // The restart hits everyone on the server, so it runs alone at the end.
  projects: [
    { name: 'live', testIgnore: /restart/, use: { ...devices['Pixel 7'] } },
    { name: 'restart', testMatch: /restart/, dependencies: ['live'], use: { ...devices['Pixel 7'] } },
    // The engines of Safari and Firefox (not installed everywhere): conversation, private chats, connection loss.
    ...(process.env.ALL_ENGINES
      ? [
          { name: 'webkit', testMatch: /talk|private/, use: { ...devices['iPhone 15'] } },
          { name: 'firefox', testMatch: /talk|private/, use: { ...devices['Desktop Firefox'] } },
        ]
      : []),
  ],
  webServer: { command: 'node scripts/dev-live.mjs --e2e', url: `http://localhost:${port}/readyz`, reuseExistingServer: false, timeout: 60_000 },
});
