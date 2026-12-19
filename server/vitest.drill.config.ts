import { mergeConfig } from "vitest/config"

import races from "./vitest.db.config"

/** Fills the source database of `scripts/restore-drill.sh`. Same settings and guards as the race tests. */
const config = mergeConfig(races, {})
config.test!.include = ["src/test/drill.fixture.ts"]
export default config
