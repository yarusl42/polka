import { defineConfig } from "vitest/config";
import path from "node:path";

/** Unit tests for the web app (pure logic: translations, money, notification texts). Browser tests live in tests/e2e. */
export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  test: {
    include: ["tests/unit/**/*.test.ts"],
    environment: "jsdom",
    environmentOptions: { jsdom: { url: "http://localhost/" } },
  },
});
