// @ts-check
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import { MUTATED_PACKAGES, checkStrykerConfig } from "./check-package-scripts.mjs"

/**
 * pulse-ui under mutation testing (owner decision 2026-11-30, K11 of Miragon/pulse#768): a
 * chart's data helpers in its ./format entry alone, as the reason in MUTATED_PACKAGES says, and
 * every one of their mutants killed. check-package-scripts.test.mjs holds the map's order and the
 * other packages' configs.
 */

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const UI = "packages/core/ui"
const config = JSON.parse(readFileSync(path.join(repoRoot, UI, "stryker.config.json"), "utf8"))

describe("pulse-ui's mutation testing", () => {
  it("names the owner's decision and the two files of a chart's data helpers", () => {
    assert.equal(
      MUTATED_PACKAGES[UI],
      "owner decision 2026-11-30 (K11 of Miragon/pulse#768): a chart's data helpers in ./format " +
        "decide what a page built on the kit draws from data Pulse did not shape, whether a " +
        "value the source does not know stays unknown or becomes a 0 " +
        "(src/format/chart-data.ts), and which series a chart's colours allow " +
        "(src/format/ramp-series.ts), so a surviving mutant is a wrong number or a wrong colour " +
        "on every such page; only those two files are mutated, not the components, the " +
        "formatters or the theme",
    )
  })

  it("mutates exactly those two files, as its reason says, and passes the gate's rules", () => {
    assert.deepEqual(config.mutate, ["src/format/chart-data.ts", "src/format/ramp-series.ts"])
    assert.deepEqual(checkStrykerConfig(UI, config), [])
  })

  it("breaks below a score of 100: no mutant of those files survives", () => {
    assert.equal(config.thresholds.break, 100)
  })

  it("runs the two suites that test them, and no other", () => {
    const vitest = readFileSync(path.join(repoRoot, UI, config.vitest.configFile), "utf8")
    assert.match(
      vitest,
      /include: \["src\/format\/chart-data\.test\.ts", "src\/format\/ramp-series\.test\.ts"\]/,
    )
  })
})
