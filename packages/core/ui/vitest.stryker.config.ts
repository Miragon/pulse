import { defineConfig, mergeConfig, type ViteUserConfig } from "vitest/config"
import base from "./vitest.config.js"

// Mutation runs (Stryker) execute the suite hundreds of times against mutated sources. Coverage
// collection would only slow that down, and the coverage THRESHOLDS would poison the result: a
// threshold failure reads as a killed mutant even when every test passed. Only a chart's data
// helpers of ./format are mutated (src/format/chart-data.ts, src/format/ramp-series.ts), and
// their suites, plain Node, test them, so the rest of the kit's suite (the renders under
// happy-dom, the pages in Chromium) stays out: mergeConfig appends to a list, so the include is
// replaced after the merge.
const merged: ViteUserConfig = mergeConfig(
  base,
  defineConfig({ test: { coverage: { enabled: false } } }),
)

export default defineConfig({
  ...merged,
  test: {
    ...merged.test,
    include: ["src/format/chart-data.test.ts", "src/format/ramp-series.test.ts"],
  },
})
