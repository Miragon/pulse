/**
 * The model's instance list over the kit's fake engine as a test hands it in
 * (instance-list-form.ts): where a Camunda 7 engine's history counts fewer instances than its
 * runtime runs, the first page of a list no filter narrows names the gap, a version's against the
 * version's running instances and the whole engine's against all of them, the definition
 * statistics read before the history's own count; a later page, a narrowed list and a cluster ask
 * nothing for it, and a failed read leaves it out and is not kept. The numbers over Camunda 7's
 * recorded engine are tools/screens.lists.history-gap.test.ts.
 */

import { afterEach, describe, expect, it, vi } from "vitest"
import type { Client } from "@miragon/pulse-c7-client"
import type { InstanceFilter, ProcessRuntime } from "@miragon/pulse-engine-core"
import { FakeEngine, FakeWorld, PatchedRuntime } from "@miragon/pulse-engine-core/testing"
import type { RuntimeEngine } from "../../lib/engine/resolve-engine.js"
import type { StatisticsRead } from "../statistics-floor.js"
import { buildInstanceListForm, type InstanceListFormRequest } from "./instance-list-form.js"

const reads = vi.hoisted(() => ({
  runtime: {} as ProcessRuntime,
  statistics: (): Promise<unknown> => Promise.reject(new Error("no statistics")),
}))

vi.mock("../../lib/engine/engine-runtime.js", () => ({ runtimeOf: () => reads.runtime }))

vi.mock("../statistics-floor.js", () => ({ readStatistics: () => reads.statistics() }))

afterEach(() => {
  reads.statistics = () => Promise.reject(new Error("no statistics"))
})

const ORDER_1 = "pulse-order:1"

/** The order of the gap's reads: the statistics, then each count of the history the gap asks. */
function world(running: Readonly<Record<string, number>>): string[] {
  const asked: string[] = []
  const engine = new FakeEngine(FakeWorld.seed().state)
  reads.runtime = new PatchedRuntime(engine, {
    countInstances: (filter: InstanceFilter) => {
      if (filter.lifecycle === undefined && filter.withIncident === undefined) {
        asked.push(`count ${filter.definitionId ?? "all"}`)
      }
      return engine.countInstances(filter)
    },
  })
  reads.statistics = () => {
    asked.push("statistics")
    const rows = Object.entries(running).map(([id, instances]) => ({
      definition: { id },
      instances,
    }))
    return Promise.resolve({ rows, readAt: 0 } as unknown as StatisticsRead)
  }
  return asked
}

/** A Camunda 7 engine of its own, so no floor holds another test's read. */
const c7 = (): RuntimeEngine => ({ engineId: "c7", client: {} as Client }) as RuntimeEngine

const cluster = (): RuntimeEngine =>
  ({ engineId: "c8", dialect: "c8", backend: {} }) as unknown as RuntimeEngine

const list = (engine: RuntimeEngine, request: Partial<InstanceListFormRequest> = {}) =>
  buildInstanceListForm(engine, { scope: "all", ...request })

describe("the model's instance list on a Camunda 7 engine whose history misses instances", () => {
  it("names a version's gap: its running instances, then the history's count of it", async () => {
    const asked = world({ [ORDER_1]: 5, "pulse-order:2": 1 })

    const data = await list(c7(), { definitionId: ORDER_1 })

    expect(data.counts).toMatchObject({ running: 2, ended: 1, all: 3 })
    expect(data.historyGap).toStrictEqual({ running: 5, counted: 3 })
    expect(asked).toStrictEqual(["statistics", `count ${ORDER_1}`])
  })

  it("names the whole engine's gap against every version's running instances", async () => {
    const asked = world({ [ORDER_1]: 5, "pulse-order:2": 4 })

    const data = await list(c7())

    expect(data).not.toHaveProperty("definitionId")
    expect(data.historyGap).toStrictEqual({ running: 9, counted: 6 })
    expect(asked).toStrictEqual(["statistics", "count all"])
  })

  it("names none where the history holds as many, or of a version the statistics do not list", async () => {
    world({ [ORDER_1]: 2 })
    const whole = await list(c7(), { definitionId: ORDER_1 })
    const asked = world({})
    const unlisted = await list(c7(), { definitionId: ORDER_1 })

    expect(whole).not.toHaveProperty("historyGap")
    expect(unlisted).not.toHaveProperty("historyGap")
    expect(asked).toStrictEqual(["statistics"])
  })

  it("leaves a gap it could not read out, and reads it again on the next call", async () => {
    world({ [ORDER_1]: 5 })
    const engine = c7()
    reads.statistics = () => Promise.reject(new Error("statistics failed"))

    const failed = await list(engine, { definitionId: ORDER_1 })
    const asked = world({ [ORDER_1]: 5 })
    const again = await list(engine, { definitionId: ORDER_1 })

    expect(failed).not.toHaveProperty("historyGap")
    expect(failed.counts).toMatchObject({ running: 2, ended: 1, all: 3 })
    expect(again.historyGap).toStrictEqual({ running: 5, counted: 3 })
    expect(asked).toStrictEqual(["statistics", `count ${ORDER_1}`])
  })
})

describe("the model's instance list asks nothing for a gap", () => {
  it.each([
    ["on a later page, which counts nothing", c7, { definitionId: ORDER_1, after: "2" }],
    ["on a list a business key narrows", c7, { businessKey: "ORD-1002" }],
    [
      "on a list an element narrows",
      c7,
      { definitionId: ORDER_1, element: "Activity_ReviewOrder" },
    ],
    ["on a cluster, which lists and counts from one store", cluster, { definitionId: ORDER_1 }],
  ])("%s", async (_name, engineOf, request) => {
    const asked = world({ [ORDER_1]: 50 })

    const data = await list(engineOf(), request)

    expect(data).not.toHaveProperty("historyGap")
    expect(asked).toStrictEqual([])
  })
})
