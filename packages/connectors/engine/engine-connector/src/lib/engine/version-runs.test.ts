/**
 * A key's versions with what each runs (#941, a lighter version read): on a cluster c8-core's read
 * beyond the contract, which counts no version's open incidents; through any other runtime of the
 * engine contract its `listVersions`, whose versions hold their runs too.
 */

import { describe, expect, it, vi } from "vitest"
import { C8Runtime } from "@miragon/pulse-c8-core"
import { BpmnProcessId, TenantId } from "@miragon/pulse-engine-core"
import { FakeEngine, FakeWorld, PatchedRuntime } from "@miragon/pulse-engine-core/testing"
import { listVersionRuns } from "./version-runs.js"

const ORDER = BpmnProcessId("pulse-order")

describe("a key's versions with what each runs", () => {
  it("are a cluster's read of them beyond the contract, never its versions with their incidents", async () => {
    const runs = [{ definition: { id: "1" }, running: 2, withIncident: 1 }]
    const listVersionRunsOf = vi.fn(() => Promise.resolve(runs))
    const listVersions = vi.fn()
    const cluster = Object.assign(Object.create(C8Runtime.prototype) as C8Runtime, {
      listVersionRuns: listVersionRunsOf,
      listVersions,
    })

    expect(await listVersionRuns(cluster, ORDER, TenantId("north"))).toBe(runs)
    expect(listVersionRunsOf).toHaveBeenCalledWith(ORDER, "north")
    expect(listVersions).not.toHaveBeenCalled()
  })

  it("are the versions another runtime of the contract lists", async () => {
    const engine = new FakeEngine(FakeWorld.seed().state)
    const listVersions = vi.fn(engine.listVersions.bind(engine))
    const runtime = new PatchedRuntime(engine, { listVersions })

    const runs = await listVersionRuns(runtime, ORDER, null)

    expect(runs).toEqual(await engine.listVersions(ORDER, null))
    expect(runs.length).toBeGreaterThan(0)
    expect(listVersions).toHaveBeenCalledWith(ORDER, null)
  })
})
