import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    testTimeout: 15000,
    exclude: ["node_modules/**", "dist/**", "tests/live/**"],
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["src/index.ts", "src/worker.ts", "src/types/**"]
    }
  }
});
