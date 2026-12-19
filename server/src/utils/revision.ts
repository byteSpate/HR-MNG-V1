import { createHash } from "node:crypto"

import { AppError } from "../middleware/errorHandler"

/**
 * A short mark of what a record said when it was read. The server sends it
 * with the record, the approver's page sends it back, and a different mark
 * means the record changed after the page was opened.
 *
 * Worked out from the fields that matter, so it needs no column of its own.
 */
export function revisionOf(fields: ReadonlyArray<string | null | undefined>): string {
  return createHash("sha256")
    .update(JSON.stringify(fields.map((f) => f ?? null)))
    .digest("hex")
    .slice(0, 24)
}

/** A missing mark is refused too: an old page cannot say what it was showing. */
export function requireRevision(current: string, reviewed: string | undefined, what: string): void {
  if (reviewed !== current) {
    throw new AppError(
      409,
      `This ${what} changed after you opened the page. Refresh the page, check it again, then decide.`
    )
  }
}
