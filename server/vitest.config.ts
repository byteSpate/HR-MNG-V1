import { fileURLToPath } from "node:url"

import { configDefaults, defineConfig } from "vitest/config"

export default defineConfig({
  test: {
    environment: "node",
    globals: true,
    // These need a real PostgreSQL: `npm run test:db`.
    exclude: [...configDefaults.exclude, "**/*.db.test.ts"],
    // The full suite loads ~350 files at once; route tests that import the whole
    // app can pass the 5s default under that load and fail the deploy gate.
    testTimeout: 15000,
    // Makes the notification fan-out a no-op in tests that do not test it.
    setupFiles: ["./src/test/setup.ts"],
    // `dotenv` never replaces a value that is already set, so these win over a
    // developer's own `.env`. Nothing listens on port 1: a test that forgets to
    // mock the database fails here instead of reaching the shared one.
    env: {
      DATABASE_URL: "postgresql://nobody:nothing@127.0.0.1:1/unit_tests_have_no_database",
      JWT_ACCESS_SECRET: "unit-test-only-access-secret",
      JWT_REFRESH_SECRET: "unit-test-only-refresh-secret",
      ATTENDANCE_GO_LIVE: "2026-01-01",
      SALES_GO_LIVE: "2026-01-01",
      SMTP_HOST: "",
      CLOUDINARY_CLOUD_NAME: "",
      CLOUDINARY_API_KEY: "",
      CLOUDINARY_API_SECRET: "",
      APP_TIMEZONE: "Asia/Dhaka",
      PERF_LOG: "off",
    },
  },
  resolve: {
    alias: [
      { find: "@", replacement: "/src" },
      // Opens test servers on 127.0.0.1 only. The file says why.
      { find: /^supertest$/, replacement: fileURLToPath(new URL("./src/test/supertest.testkit.ts", import.meta.url)) },
    ],
  },
})
