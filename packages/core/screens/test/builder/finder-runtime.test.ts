import { InstanceId, type InstanceSummary, type ProcessRuntime } from "@miragon/pulse-engine-core"
import { describe, expect, test, vi } from "vitest"
import { Finder, ScreenJson, type FinderReads, type RunningFinds } from "../../src/builder/index.js"
import { Instances } from "./support/instances.js"
import { ScreenWorld } from "./support/world.js"

const RUNNING: InstanceSummary = Instances.summary({
  id: InstanceId("runtime-1"),
  businessKey: "ORD-1003",
})

const NOTHING: RunningFinds = { byId: [], byBusinessKey: [], cut: false }

function withoutHistory(patch: Partial<ProcessRuntime> = {}): ProcessRuntime {
  return ScreenWorld.world({ countInstances: () => Promise.resolve({ count: 0 }), ...patch })
}

const find = async (text: string, reads: FinderReads) =>
  ScreenJson.find(await Finder.read("conformance", text, reads, () => ScreenWorld.AS_OF))

describe("the finder on an engine whose history misses running instances", () => {
  test("asks the runtime for running instances by the id and the business key, and says so", async () => {
    const findRunning = vi.fn(() =>
      Promise.resolve<RunningFinds>({ byId: [], byBusinessKey: [RUNNING], cut: false }),
    )
    const runtime = withoutHistory()

    const screen = await find("ORD-1003", Object.assign(runtime, { findRunning }))

    expect(findRunning).toHaveBeenCalledWith("ORD-1003", Finder.MOST)
    expect(screen.hits.map((hit) => hit.id)).toEqual(["fake-ORD-1003", "runtime-1"])
    expect(screen.searchedRuntime).toBe(true)
    expect(screen.historyGap).toStrictEqual({ running: 5, counted: 0 })
  })

  test("lists a running instance the runtime holds by its id first, once, and its key's cut", async () => {
    const byId = Instances.summary({ id: InstanceId("runtime-2") })
    const runtime = withoutHistory({ searchInstances: () => Promise.resolve({ items: [] }) })
    const findRunning = () => Promise.resolve({ byId: [byId], byBusinessKey: [byId], cut: true })

    const screen = await find("runtime-2", Object.assign(runtime, { findRunning }))

    expect(screen.hits.map((hit) => hit.id)).toEqual(["runtime-2"])
    expect(screen.cut).toBe(true)
  })

  test("asks no runtime where the history misses nothing, nor where the dialect has none", async () => {
    const findRunning = vi.fn(() => Promise.resolve(NOTHING))

    const whole = await find("ORD-1003", Object.assign(ScreenWorld.world(), { findRunning }))
    const without = await find("ORD-1003", withoutHistory())

    expect(findRunning).not.toHaveBeenCalled()
    expect(whole).not.toHaveProperty("searchedRuntime")
    expect(without).not.toHaveProperty("searchedRuntime")
    expect(without.historyGap).toStrictEqual({ running: 5, counted: 0 })
  })

  test("fails as the runtime's read fails: its running instances are the screen's hits", async () => {
    const down = new Error("down")
    const findRunning = () => Promise.reject(down)

    await expect(find("ORD-1003", Object.assign(withoutHistory(), { findRunning }))).rejects.toBe(
      down,
    )
  })
})

describe("the instances a business key finds", () => {
  const ROOT = Instances.summary({ id: InstanceId("root"), businessKey: "ORD-9" })
  const CALLED = Instances.summary({
    id: InstanceId("called"),
    businessKey: "ORD-9",
    parentInstanceId: InstanceId("root"),
  })

  test("list the roots first, the instances another one called below them, each marked", () => {
    const screen = ScreenJson.find(
      Finder.of({
        engine: "c8",
        asOf: ScreenWorld.AS_OF,
        byId: { items: [] },
        byBusinessKey: { items: [CALLED, ROOT] },
        historyGap: undefined,
      }),
    )

    expect(screen.hits.map((hit) => [hit.id, hit.called ?? false])).toEqual([
      ["root", false],
      ["called", true],
    ])
  })

  test("never mark the instance the text names by its id, which comes first", () => {
    const screen = ScreenJson.find(
      Finder.of({
        engine: "c8",
        asOf: ScreenWorld.AS_OF,
        byId: { items: [CALLED] },
        byBusinessKey: { items: [CALLED, ROOT] },
        historyGap: undefined,
      }),
    )

    expect(screen.hits.map((hit) => [hit.id, hit.called ?? false])).toEqual([
      ["called", false],
      ["root", false],
    ])
  })
})
