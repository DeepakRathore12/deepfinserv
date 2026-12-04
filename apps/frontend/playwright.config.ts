import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests. Do not run this file directly: `pnpm e2e` (from the repository root) starts a dedicated
 * test API and frontend on their own ports against a disposable local database, then runs Playwright.
 * e2e/global-setup.ts stops the run if the target is not that test stack, so the suite cannot reach a
 * development, staging or production server.
 *
 * E2E_BASE_URL has no default on purpose. E2E_BROWSER_CHANNEL (for example "chrome" or "msedge") uses an
 * installed browser instead of the one downloaded by `playwright install`.
 */
const channel = process.env.E2E_BROWSER_CHANNEL || undefined;

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: process.env.E2E_BASE_URL,
    trace: 'retain-on-failure',
    reducedMotion: 'reduce',
    channel,
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], channel } },
    { name: 'mobile', use: { ...devices['Pixel 7'], channel } },
  ],
});
