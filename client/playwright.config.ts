import { defineConfig, devices } from "@playwright/test";

// Admin end-to-end tests. They run in a real browser against the Next app, with
// every /api call answered by mocks (e2e/mock-api.ts), so no Go server, database
// or 3x-ui panel is needed and nothing real is ever changed.
//
//   npm run test:e2e                     starts `next dev` on port 3100
//                                        (on CI: `next start`, after `npm run build`)
//   E2E_BASE_URL=http://localhost:3000 npm run test:e2e   uses a running server
const external = process.env.E2E_BASE_URL;
const port = 3100;

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL: external ?? `http://localhost:${port}`,
    trace: "retain-on-failure",
    ...devices["Desktop Chrome"],
    viewport: { width: 1440, height: 900 },
    launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : undefined,
  },
  webServer: external
    ? undefined
    : {
        command: process.env.CI ? `npx next start -p ${port}` : `npx next dev -p ${port}`,
        url: `http://localhost:${port}`,
        reuseExistingServer: true,
        timeout: 180_000,
        // The connection check's direct address; the mocks answer it (see mock-api.ts).
        env: { NEXT_PUBLIC_PING_URL: "https://ping.e2e.test" },
      },
});
