import { defineConfig, devices } from '@playwright/test';

const port = 4173;
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 45_000,
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? `http://localhost:${port}/`,
    actionTimeout: 15_000,
    trace: 'off',
    serviceWorkers: 'block',
  },
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : { command: `npm run preview`, port, reuseExistingServer: !process.env.CI, timeout: 60_000 },
  projects: [
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
  ],
});
