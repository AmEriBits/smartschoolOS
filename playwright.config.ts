import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  retries: 0,
  reporter: "line",
  use: {
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "mobile",
      use: {
        ...devices["iPhone 13"],
        browserName: "chromium",
      },
    },
  ],
  webServer: [
    {
      command: "npm run dev --workspace=@smartschools/platform-console",
      url: "http://localhost:3002",
      reuseExistingServer: true,
      timeout: 120_000,
    },
    {
      command: "npm run dev --workspace=@smartschools/web -- --port 3003 --webpack",
      url: "http://localhost:3003",
      reuseExistingServer: true,
      timeout: 120_000,
    },
  ],
});
