import { defineConfig, devices } from "@playwright/test";
import os from "node:os";
import path from "node:path";
import { ADMIN_EMAIL, API_PORT, WEB_PORT } from "./tests/e2e/constants";

/**
 * Browser tests. `npm run test:e2e` starts a fresh API server (temporary database, offline currency rates)
 * and the web app, then drives Chromium through the real screens.
 *
 * Uses Playwright's Chromium (`npx playwright install chromium` once). To use an installed Chrome instead,
 * set CHROME_PATH, e.g. CHROME_PATH=/usr/bin/google-chrome npm run test:e2e
 */
const RUN_DIR = process.env.E2E_RUN_DIR ?? path.join(os.tmpdir(), `polka-e2e-${process.env.E2E_RUN_ID ?? Date.now().toString(36)}`);
process.env.E2E_RUN_DIR = RUN_DIR; // the same directory in the test workers

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  // One shared database: specs run one after another
  workers: 1,
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    locale: "en-US",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    launchOptions: process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, args: ["--no-sandbox"] } : undefined,
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1360, height: 900 } }, testIgnore: /mobile\.spec/ },
    { name: "mobile", use: { ...devices["Pixel 7"] }, testMatch: /mobile\.spec/ },
  ],
  webServer: [
    {
      command: "npx tsx src/index.ts",
      cwd: "server",
      url: `http://localhost:${API_PORT}/api/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        NODE_ENV: "development",
        PORT: String(API_PORT),
        DATABASE_FILE: path.join(RUN_DIR, "polka.db"),
        UPLOAD_DIR: path.join(RUN_DIR, "uploads"),
        PRIVATE_DIR: path.join(RUN_DIR, "private"),
        APP_URL: `http://localhost:${WEB_PORT}`,
        ADMIN_EMAILS: ADMIN_EMAIL,
        RATES_OFFLINE: "true",
        RATE_LIMIT_FACTOR: "1000",
        BCRYPT_ROUNDS: "4",
        // The page template the server fills in for search engines (the Vite dev server serves the app itself)
        CLIENT_DIR: path.resolve("server/test/fixtures/client"),
      },
    },
    {
      command: `npx vite --port ${WEB_PORT} --strictPort`,
      url: `http://localhost:${WEB_PORT}`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: { API_URL: `http://localhost:${API_PORT}` },
    },
  ],
});
