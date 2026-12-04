import { defineConfig, devices } from "@playwright/test";

export const WEB_PORT = 5174;

/**
 * ADR-0009 E2E: the real web app, API and worker against a throwaway Postgres (global-setup.ts).
 * Separate ports, so it never touches the dev database or a running `pnpm dev`.
 */
export default defineConfig({
  testDir: "tests",
  globalSetup: "./global-setup.ts",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  workers: 1, // one shared database: scenarios use different customers, but keep it simple
  reporter: [["list"]],
  use: { baseURL: `http://localhost:${WEB_PORT}`, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
