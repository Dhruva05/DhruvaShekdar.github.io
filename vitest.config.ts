import path from "node:path";
import { defineConfig } from "vitest/config";

/**
 * Tests import application modules directly, so they need the same `@/` alias
 * that `tsconfig.json` defines for the app build.
 */
export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  test: {
    include: ["src/**/*.test.ts"],
  },
});
