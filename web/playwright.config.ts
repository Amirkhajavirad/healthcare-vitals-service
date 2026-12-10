import { defineConfig, devices } from "@playwright/test";

// End-to-end tests against the REAL docker compose stack (db + api + web).
// Start it first: `docker compose up -d --build` (repo root). See the README "End-to-end tests".
export default defineConfig({
  testDir: "./e2e",
  // global-setup.ts wipes and reseeds the database once per run.
  globalSetup: "./e2e/global-setup.ts",
  // One shared database: run the tests one after another so they cannot disturb each other.
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
