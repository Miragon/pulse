import { describe, expect, test } from "vitest"
import { EngineBulkRuns } from "../../src/host-kit/connections/engine-bulk-runs.js"
import type { EngineTarget } from "../../src/host-kit/connections/engine-target.js"
import { LOCAL_TARGET } from "./support/local-target.js"

function target(name: string, endpoint: string): EngineTarget {
  return { ...LOCAL_TARGET, name, endpoint }
}

describe("the bulk runs of an engine", () => {
  test("are shared by every profile of the same endpoint, however it is written", () => {
    const runs = new EngineBulkRuns()
    const same = runs.of(target("shop-dev", "http://LOCALHOST:18090/engine-rest/"))

    expect(runs.of(target("shop-ops", "http://localhost:18090/engine-rest"))).toBe(same)
    expect(runs.of(target("prod-eu", "https://prod-eu.example.com/engine-rest"))).not.toBe(same)
  })

  test("stay apart for two engines of one host", () => {
    const runs = new EngineBulkRuns()

    expect(runs.of(target("a", "http://localhost:18090/engine-rest"))).not.toBe(
      runs.of(target("b", "http://localhost:18090/other-rest")),
    )
  })
})
