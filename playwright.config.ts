import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: '/tmp/test-results',
  reporter: 'list',
  forbidOnly: true,
  retries: 0,
  workers: 1,
  use: { baseURL: process.env.BASE_URL ?? 'http://app-test:3000' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
