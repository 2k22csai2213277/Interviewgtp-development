import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e/live",
  timeout: 120_000,
  retries: 0,
  use: {
    baseURL: process.env.PLAYWRIGHT_LIVE_BASE_URL || "http://localhost:5173",
    headless: true,
    screenshot: "only-on-failure"
  }
});
