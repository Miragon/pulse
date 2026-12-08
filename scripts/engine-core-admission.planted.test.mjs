// @ts-check
import assert from "node:assert/strict"
import { before, describe, it } from "node:test"
import { WRITE_SETS, readKit, runByBoth, setsBothRun, unproven } from "./engine-core-admission.mjs"

/**
 * The reading of engine-core's admission rule (scripts/engine-core-admission.mjs) over planted
 * suites (#842 S2): a write port one dialect registers stays ahead of the rule and one both
 * register is admitted, the Stop of a migration only where both register it, and a call with a
 * subset of a set, or of a method the rule does not name (`toString`, `hasOwnProperty`), registers
 * nothing. The kit's law names and the runtimes are the repository's; the suites are planted.
 */

describe("engine-core's admission rule over planted suites (#842 S2)", () => {
  /** @type {ReturnType<typeof readKit>} */
  let rule
  before(() => {
    rule = readKit()
  })

  /** Each dialect's planted suite: one file of the calls given. */
  const planted = (/** @type {Record<string, string[]>} */ calls) =>
    Object.fromEntries(
      Object.entries(calls).map(([dialect, lines]) => [
        dialect,
        [{ file: `${dialect}.engine.test.ts`, text: lines.join("\n") }],
      ]),
    )
  const READS = "kit.registerRuntimeLaws(() => harness)"
  const RETRIES = "new ConformanceKit(test).registerIncidentRetryLaws(() => harness)"
  const WHOLE = "kit.registerCommandLaws(() => harness)"

  it("keeps a write port one dialect registers ahead of the rule", () => {
    const { laws, runtimes } = rule
    const bothRun = setsBothRun(planted({ c7: [READS, RETRIES], c8: [READS] }))
    assert.deepEqual([...bothRun], ["read"])
    assert.equal(
      unproven(["incident retries:"], laws, bothRun, runtimes),
      "one dialect alone runs the incident retries: laws",
    )
    assert.equal(runByBoth(["incident retries:"], laws, bothRun, runtimes), false)
  })

  it("admits a write port both dialects register, and no other port", () => {
    const { laws, runtimes } = rule
    const bothRun = setsBothRun(planted({ c7: [READS, WHOLE], c8: [READS, RETRIES] }))
    assert.deepEqual([...bothRun], ["read", "incidentRetries"])
    assert.equal(unproven(["incident retries:"], laws, bothRun, runtimes), undefined)
    assert.equal(runByBoth(["incident retries:"], laws, bothRun, runtimes), true)
    assert.equal(runByBoth(["variable changes:"], laws, bothRun, runtimes), false)
    assert.equal(runByBoth(["incident retries:", "token moves:"], laws, bothRun, runtimes), false)
  })

  it("admits the Stop of a migration only where both dialects register it with both ports", () => {
    const { laws, runtimes } = rule
    const migrations = "kit.registerInstanceMigrationLaws(() => harness)"
    const alone = setsBothRun(planted({ c7: [WHOLE], c8: [migrations] }))
    assert.deepEqual([...alone], ["instanceMigrations"])
    assert.equal(runByBoth(["instance migrations:"], laws, alone, runtimes), true)
    assert.equal(runByBoth(["migration stops:"], laws, alone, runtimes), false)
    const stops = "kit.registerMigrationStopLaws(() => harness)"
    const both = setsBothRun(planted({ c7: [WHOLE], c8: [migrations, stops] }))
    assert.equal(runByBoth(["migration stops:"], laws, both, runtimes), true)
  })

  it("reads a suite's calls of methods it does not name, toString and the like, as no set", () => {
    const formats = [
      READS,
      "const port = (8080).toString(16)",
      "const own = world.hasOwnProperty(key)",
      'const shown = count.toLocaleString("de")',
      "const plain = id.valueOf()",
    ]
    assert.deepEqual([...setsBothRun(planted({ c7: formats, c8: [READS] }))], ["read"])
  })

  it("reads the whole command set as every write set, and a call with a subset as none", () => {
    assert.deepEqual([...setsBothRun(planted({ c7: [WHOLE], c8: [WHOLE] }))], WRITE_SETS)
    const subset =
      "kit.registerIncidentRetryLaws(() => harness, ConformanceKit.incidentRetryLaws())"
    assert.deepEqual([...setsBothRun(planted({ c7: [WHOLE], c8: [subset] }))], [])
  })
})
