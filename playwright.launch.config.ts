import { defineConfig, devices } from '@playwright/test';

/**
 * The way to the start: presentation, pre-registration, waiting page, maintenance, opening. On a server of its own,
 * because each step concerns everybody on it. One engine after the other, each with its own beginning.
 */
process.env.E2E = 'launch';
export default defineConfig({
  testDir: 'tests/launch',
  timeout: 90_000,
  workers: 1,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: 'http://localhost:4170/', actionTimeout: 15_000, trace: 'off', screenshot: process.env.SHOTS ? 'only-on-failure' : 'off', serviceWorkers: 'block' },
  projects: [
    { name: 'chromium', use: { ...devices['Pixel 7'] } },
    ...(process.env.ALL_ENGINES
      ? [
          { name: 'webkit', use: { ...devices['iPhone 11'], deviceScaleFactor: 1, actionTimeout: 40_000 } },
          { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
        ]
      : []),
  ],
  webServer: { command: 'node scripts/dev-live.mjs --launch', url: 'http://localhost:4170/readyz', reuseExistingServer: false, timeout: 20_000 },
});
