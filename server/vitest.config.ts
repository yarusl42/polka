import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    // Every test file runs in its own process with a fresh in-memory database
    pool: "forks",
    isolate: true,
    env: { NODE_ENV: "test", DATABASE_FILE: ":memory:", UPLOAD_DIR: "/tmp/polka-test-uploads", RATE_LIMIT_FACTOR: "1000", APP_URL: "http://localhost:5173", BCRYPT_ROUNDS: "4", ADMIN_EMAILS: "admin@test.dev", PRIVATE_DIR: "/tmp/polka-test-private", CLIENT_DIR: "test/fixtures/client" },
    testTimeout: 20000,
  },
});
