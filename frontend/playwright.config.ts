import { defineConfig } from '@playwright/test';

// End-to-end test of the student journey (IP-131), against the app running locally:
// start the API (`uv run uvicorn app.main:app --port 8000` in backend/) first, then
//   npm run e2e
// It uses the real API and AI, so a run makes a few AI calls (a quiz and a mind map).
// The website is started for you if it isn't running. Chrome must be installed (or run
// `npx playwright install chromium` and remove `channel` below).
export default defineConfig({
  testDir: './e2e',
  timeout: 5 * 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3000',
    channel: 'chrome',
    headless: true,
    viewport: { width: 1366, height: 860 },
    actionTimeout: 30_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:3000',
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
