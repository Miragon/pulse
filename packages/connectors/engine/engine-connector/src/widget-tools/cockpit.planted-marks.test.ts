import { describe, expect, it, vi } from "vitest"
import { z } from "zod"
import type { Client } from "@miragon/pulse-c7-client"
import { DEFAULT_VERDICT_THRESHOLDS } from "@miragon/pulse-c7-core"
import { FakeEngine, FakeWorld } from "@miragon/pulse-engine-core/testing"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import { type ContractRuntime, createEngineRegistry } from "../lib/engine/resolve-engine.js"
import type { CockpitSection, EngineDialect } from "../view-models.js"
import type * as Dialects from "../view-models.dialects.js"
import { registerCockpitWidgetTools } from "./cockpit.js"
import { cockpitOf, dataOf, textOf } from "./cockpit.test-support.js"

/**
 * `engine_open_cockpit` on a server of Camunda 8 engines alone follows the routes' marks by data
 * alone (#767, slice C1): where the default view is, what its description says and whether it
 * takes `engine`. No route of one engine serves a cluster yet, so this file plants marks in
 * `ROUTE_DIALECTS` as the slices that serve a cluster's route will (C2 the overview first), each
 * test on today's table with the routes it names serving Camunda 8 too.
 */

/** Today's marks as the module has them, and the table the mock hands out, which a test plants. */
interface Marks {
  real: Record<string, readonly string[]>
  table: Record<string, readonly string[]>
}

const marks = vi.hoisted((): Marks => ({ real: {}, table: {} }))

vi.mock("../view-models.dialects.js", async (importOriginal) => {
  const real = await importOriginal<typeof Dialects>()
  marks.real = { ...real.ROUTE_DIALECTS }
  marks.table = { ...real.ROUTE_DIALECTS }
  return {
    ...real,
    ROUTE_DIALECTS: marks.table,
    routeServes: (section: CockpitSection, dialect: EngineDialect | undefined) =>
      marks.table[section]?.includes(dialect ?? "c7") === true,
  }
})

/** Today's marks, the routes of `sections` serving Camunda 8 besides. */
function plant(...sections: CockpitSection[]) {
  Object.assign(marks.table, marks.real)
  for (const section of sections) marks.table[section] = ["c7", "c8"]
}

/** The cockpit tool on a server of the one Camunda 8 engine `c8`, whose runtime is a spy. */
function cockpitOnCluster() {
  const runtime = vi.fn<ContractRuntime>(() => new FakeEngine(FakeWorld.seed().state))
  const recording = recordingModuleServer()
  registerCockpitWidgetTools({
    server: recording.server,
    registry: createEngineRegistry(
      [{ id: "c8", baseUrl: "https://c8.example/v2", flavor: "camunda8" }],
      (e) => ({ __engine: e.id }) as unknown as Client,
      { contractRuntime: () => runtime },
    ),
    healthThresholds: DEFAULT_VERDICT_THRESHOLDS,
    toolset: "read-only",
    registered: new Set(),
  })
  const { definition, handler } = cockpitOf(recording)
  const input = definition.inputSchema as z.ZodObject
  const description = (recording.tool(definition.name).config as { description: string })
    .description
  const enumOf = (key: string) =>
    (z.toJSONSchema(input.shape[key] as z.ZodType) as { enum?: string[] }).enum
  return { runtime, handler, input, description, enumOf }
}

describe("engine_open_cockpit on clusters alone, by the routes' marks", () => {
  it("today's marks: it opens the landing and takes no `engine`", async () => {
    plant()
    const { handler, input, description, enumOf } = cockpitOnCluster()
    expect(enumOf("view")).toEqual(["board", "landing"])
    expect(input.shape.engine).toBeUndefined()
    expect(description).toContain("landing (the default)")
    expect(dataOf(await handler({}))).toMatchObject({ start: { view: { section: "landing" } } })
  })

  it("the overview serving them: it opens there, takes `engine`, and names no view it lacks", async () => {
    plant("overview")
    const { runtime, handler, input, description, enumOf } = cockpitOnCluster()
    expect(enumOf("view")).toEqual(["overview", "board", "landing"])
    expect(enumOf("engine")).toEqual(["c8"])
    expect(description).toContain("by default the overview")
    expect(description).not.toMatch(/instance-detail|history/)
    // Without `view` the overview takes `engine`, which the landing would refuse.
    expect(input.safeParse({ engine: "c8" }).success).toBe(true)
    // Its feed reads no cluster until the slice that serves it: refused, nothing read.
    const opened = await handler({})
    expect(opened.isError).toBe(true)
    expect(textOf(opened)).toMatch(/^\[ENGINE_DIALECT_NOT_SERVED\] Engine "c8" is a Camunda 8/)
    expect(runtime).not.toHaveBeenCalled()
  })

  it("an instance and its history serving them, not the overview: the landing stays the default", async () => {
    plant("instance-detail", "history")
    const { handler, input, description, enumOf } = cockpitOnCluster()
    expect(enumOf("view")).toEqual(["instance-detail", "history", "board", "landing"])
    expect(enumOf("engine")).toEqual(["c8"])
    expect(description).toContain("landing (the default)")
    expect(description).toContain("instance-detail needs a running instance")
    expect(description).not.toContain("overview")
    const refused = input.safeParse({ engine: "c8" })
    expect(refused.error?.issues.map((issue) => issue.message)).toEqual([
      'view "landing" opens no single engine: it takes no engine.',
    ])
    expect(dataOf(await handler({}))).toMatchObject({
      engineId: null,
      start: { view: { section: "landing" } },
    })
  })
})
