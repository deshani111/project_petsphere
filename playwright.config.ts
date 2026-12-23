import { defineConfig, devices } from "@playwright/test";

const isolatedDatabase = process.env.PETSPHERE_E2E_DATABASE_URL;
const isolatedProduction = process.env.PETSPHERE_E2E_PRODUCTION === "1";
const appDirectory = process.env.PETSPHERE_E2E_APP_DIR;
if (isolatedProduction && (!isolatedDatabase || !appDirectory)) {
  throw new Error("Isolated production tests require PETSPHERE_E2E_DATABASE_URL and PETSPHERE_E2E_APP_DIR.");
}
const baseURL = isolatedProduction
  ? "http://localhost:3101"
  : isolatedDatabase ? "http://localhost:3100" : "http://localhost:3000";

export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.{js,ts}",
  // These visual fixtures are intentionally served only in development by
  // app/design-preview/payments/layout.tsx. Their scenarios run in the dev suite.
  ...(isolatedProduction ? { testIgnore: ["**/payments-design.spec.js", "**/booking-details.spec.js", "**/booking-eligibility.spec.js", "**/booking-service-dates.spec.js"] } : {}),

  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI || isolatedDatabase ? 1 : 2,
  timeout: isolatedDatabase ? 120000 : 30000,
  expect: { timeout: isolatedDatabase ? 30000 : 5000 },

  reporter: "html",

  use: {
    baseURL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },

  // Start Next.js automatically before running tests
  webServer: {
    command: isolatedProduction
      ? "node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3101"
      : isolatedDatabase ? "npm run dev -- --webpack -p 3100" : "npm run dev",
    ...(appDirectory ? { cwd: appDirectory } : {}),
    url: baseURL,
    reuseExistingServer: !isolatedDatabase && !process.env.CI,
    timeout: 120000,
    ...(isolatedDatabase ? { env: { DATABASE_URL: isolatedDatabase, PETSPHERE_E2E_DATABASE_URL: isolatedDatabase, PETSPHERE_E2E_BASE_URL: baseURL, APP_BASE_URL: baseURL, TRUSTED_PROXY_IPS: "unknown", AUTH_SECRET: "petsphere-browser-only-secret-please-never-use-in-production-2026", REVIEW_CRON_SECRET: "browser-only-review-cron-secret", BANK_ACCOUNT_ENCRYPTION_KEY: Buffer.alloc(32, 9).toString("base64") } } : {}),
  },

  // Start with Chromium. Add other browsers later.
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});
