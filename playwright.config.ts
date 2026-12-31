import { defineConfig, devices } from "@playwright/test";

const appPort = process.env.E2E_PORT ?? "3299";
const simulatedNetlifyIp = (address: string) => ({
  extraHTTPHeaders: { "x-nf-client-connection-ip": address },
});

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: {
    timeout: 10_000,
  },
  use: {
    baseURL: process.env.E2E_BASE_URL ?? `http://localhost:${appPort}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], ...simulatedNetlifyIp("198.51.100.11") },
    },
    {
      name: "firefox",
      use: { ...devices["Desktop Firefox"], ...simulatedNetlifyIp("198.51.100.12") },
    },
    {
      name: "webkit",
      use: { ...devices["Desktop Safari"], ...simulatedNetlifyIp("198.51.100.13") },
    },
  ],
  webServer: {
    command: "node e2e/helpers/e2e-server.mjs",
    url: `http://127.0.0.1:${appPort}/api/health`,
    timeout: 120_000,
    reuseExistingServer: !process.env.CI,
  },
});
