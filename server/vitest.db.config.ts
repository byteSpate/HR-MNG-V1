import { fileURLToPath } from "node:url"

import { defineConfig } from "vitest/config"

/**
 * Tests that need a real PostgreSQL: `npm run test:db`.
 *
 * They empty every table, so `src/test/db.testkit.ts` refuses any database that is
 * not on this computer or whose name does not end in `_race_test`.
 *
 * Every setting the server reads is given here. `dotenv` never replaces a
 * value that is already set, so a developer's own `.env` cannot point these
 * tests at a shared database or at the real mail server.
 */
export default defineConfig({
  test: {
    environment: "node",
    globals: true,
    include: ["src/**/*.db.test.ts"],
    // One database, emptied before each test.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
    env: {
      DATABASE_URL: process.env.RACE_TEST_DATABASE_URL ?? "",
      JWT_ACCESS_SECRET: "race-test-only-access-secret",
      JWT_REFRESH_SECRET: "race-test-only-refresh-secret",
      // After the payroll month these tests use, so a fixture employee with
      // no attendance is "not tracked" instead of absent.
      ATTENDANCE_GO_LIVE: "2026-08-01",
      SALES_GO_LIVE: "2026-08-01",
      SMTP_HOST: "",
      APP_TIMEZONE: "Asia/Dhaka",
      PERF_LOG: "off",
    },
  },
  resolve: {
    alias: [
      // Opens test servers on 127.0.0.1 only. The file says why.
      { find: /^supertest$/, replacement: fileURLToPath(new URL("./src/test/supertest.testkit.ts", import.meta.url)) },
    ],
  },
})
