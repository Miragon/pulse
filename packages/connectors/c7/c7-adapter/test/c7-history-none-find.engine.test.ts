import type { ProcessRuntime } from "@miragon/pulse-engine-core"
import type { SeededWorld } from "@miragon/pulse-engine-core/testing"
import { Finder, ScreenJson } from "@miragon/pulse-screens/builder"
import { afterAll, beforeAll, describe, expect, test } from "vitest"
import { C7Adapter } from "../src/index.js"
import {
  ENGINE_IMAGE,
  RUNS_ON_CAMUNDA_7,
  startEngine,
  type RunningEngine,
} from "./support/engine-container.js"
import { seedWorld } from "./support/world.js"

const GAP = { running: 5, counted: 0 }

describe.skipIf(!RUNS_ON_CAMUNDA_7)(`the search on ${ENGINE_IMAGE} at history level NONE`, () => {
  let engine: RunningEngine | undefined
  let runtime: ProcessRuntime | undefined
  let world: SeededWorld | undefined

  beforeAll(async () => {
    engine = await startEngine(ENGINE_IMAGE, "none")
    world = await seedWorld(engine.url)
    runtime = new C7Adapter().runtime({ endpoint: engine.url, credentials: { kind: "none" } })
  })

  afterAll(async () => {
    await engine?.stop()
  })

  function seeded(): { runtime: ProcessRuntime; world: SeededWorld } {
    if (runtime === undefined || world === undefined) throw new Error("the engine did not start")
    return { runtime, world }
  }

  const find = async (text: string) =>
    Finder.read("none", text, seeded().runtime, () => new Date("2026-11-28T09:00:00.000Z"))

  test("finds a running instance by its exact business key in the runtime, and says it read it", async () => {
    const screen = ScreenJson.find(await find("ORD-1001"))

    expect(screen.hits.map(({ id, businessKey, state }) => [id, businessKey, state])).toEqual([
      [seeded().world.instanceIds["ORD-1001"], "ORD-1001", "running"],
    ])
    expect(screen.hits[0]?.definition).toMatchObject({ bpmnProcessId: "pulse-order", version: 1 })
    expect(screen.historyGap).toEqual(GAP)
    expect(screen.searchedRuntime).toBe(true)
  })

  test("finds a running instance by its id, flagged with its incident", async () => {
    const { world } = seeded()

    const screen = ScreenJson.find(await find(world.instanceIds["ORD-1002"]))

    expect(screen.hits.map(({ id, hasIncident }) => [id, hasIncident])).toEqual([
      [world.instanceIds["ORD-1002"], true],
    ])
  })

  test("finds an instance another one called by its id, naming the instance that called it", async () => {
    const { runtime: reads, world } = seeded()
    const caller = world.instanceIds["DSP-3001"]
    const detail = await reads.getInstanceDetail(caller)
    const called = detail?.calledInstances[0]?.id ?? "none"

    const model = await find(called)

    expect(model.hits.map(({ id, parentInstanceId }) => [id, parentInstanceId])).toEqual([
      [called, caller],
    ])
  })

  test("never finds an ended instance, which the runtime holds no more", async () => {
    const screen = ScreenJson.find(await find("ORD-1003"))

    expect(screen.hits).toEqual([])
    expect(screen.searchedRuntime).toBe(true)
    expect(screen.historyGap).toEqual(GAP)
  })
})
