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
  use: { baseURL: `http://localhost:${port}/`, actionTimeout: 10_000, trace: 'off', screenshot: process.env.SHOTS ? 'only-on-failure' : 'off', serviceWorkers: 'block' },
  // The restart hits everyone on the server, so it runs alone at the end.
  projects: [
    { name: 'live', testIgnore: /restart/, use: { ...devices['Pixel 7'] } },
    { name: 'restart', testMatch: /restart/, dependencies: process.env.ALL_ENGINES ? ['live', 'webkit', 'firefox'] : ['live'], use: { ...devices['Pixel 7'] } },
    // The engines of Safari and Firefox (not installed everywhere): conversation, private chats, connection loss, layout, updates.
    // One after the other: they share one chat, and WebKit draws slowly on machines without a graphics card.
    // Its pictures are therefore no finer than needed; sizes and positions stay those of the phone.
    ...(process.env.ALL_ENGINES
      ? [
          { name: 'webkit', testMatch: /talk|private|mobile|update|member|companion/, timeout: 180_000, workers: 2, expect: { timeout: 15_000 }, dependencies: ['live'], use: { ...devices['iPhone 11'], deviceScaleFactor: 1, actionTimeout: 40_000 } },
          { name: 'firefox', testMatch: /talk|private|mobile|update|member|companion/, expect: { timeout: 10_000 }, dependencies: ['webkit'], use: { ...devices['Desktop Firefox'] } },
        ]
      : []),
  ],
  webServer: { command: 'node scripts/dev-live.mjs --e2e', url: `http://localhost:${port}/readyz`, reuseExistingServer: false, timeout: 20_000 },
});
