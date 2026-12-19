import { vi } from "vitest"

// `emitEvent` writes notifications through `inbox.fanout`. Most service tests
// hand it a fake transaction with only `event.create`, so the fan-out is a
// no-op everywhere by default. `inbox.fanout.test.ts` calls `vi.unmock` to
// test the real one.
vi.mock("../modules/inbox/inbox.fanout", () => ({
  fanOutEvent: vi.fn(async () => {}),
  closeRequest: vi.fn(async () => {}),
  resolveUserIds: vi.fn(async () => []),
}))

// A mocked database has no locks to take. `*.db.test.ts` runs the real ones
// against PostgreSQL, without this file (see vitest.db.config.ts).
vi.mock("../utils/row-lock", () => ({
  lockRow: vi.fn(async () => {}),
  lockPayrollMonths: vi.fn(async () => {}),
}))
