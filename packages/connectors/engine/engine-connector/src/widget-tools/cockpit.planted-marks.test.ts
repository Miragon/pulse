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
import { cockpitOf, dataOf } from "./cockpit.test-support.js"

/**
 * `engine_open_cockpit` on a server of Camunda 8 engines alone follows the routes' marks by data
 * alone (#767, slice C1): where the default view is, what its description says and whether it
 * takes `engine`. Today's table serves a cluster's overview and incidents (C2), a cause (C7), its
 * process (C4), its instance list (C3), an instance and its history (C5) and its jobs (J4 of #841),
 * and opens its incident at its instance (C7, `START_REROUTED`); this file plants marks in
 * `ROUTE_DIALECTS` over the table before C2, whose routes of one engine served Camunda 7 alone and
 * none was rerouted, as each slice that serves a cluster's route does, the routes a test names
 * serving Camunda 8 too.
 */

/**
 * Today's marks and reroutes as the module has them, and the tables the mock hands out, which a
 * test plants, with the dialects each view opens on that they make (`START_DIALECTS`).
 */
interface Marks {
  real: Record<string, readonly string[]>
  table: Record<string, readonly string[]>
  realRerouted: Record<string, readonly string[]>
  rerouted: Record<string, readonly string[]>
  start: Record<string, readonly string[]>
}

const marks = vi.hoisted((): Marks => ({
  real: {},
  table: {},
  realRerouted: {},
  rerouted: {},
  start: {},
}))

vi.mock("../view-models.dialects.js", async (importOriginal) => {
  const real = await importOriginal<typeof Dialects>()
  marks.real = { ...real.ROUTE_DIALECTS }
  marks.table = { ...real.ROUTE_DIALECTS }
  marks.realRerouted = { ...real.START_REROUTED }
  marks.rerouted = { ...real.START_REROUTED }
  marks.start = { ...real.START_DIALECTS }
  return {
    ...real,
    ROUTE_DIALECTS: marks.table,
    START_REROUTED: marks.rerouted,
    START_DIALECTS: marks.start,
    routeServes: (section: CockpitSection, dialect: EngineDialect | undefined) =>
      marks.table[section]?.includes(dialect ?? "c7") === true,
    reroutedOn: (section: CockpitSection, dialect: EngineDialect) =>
      marks.rerouted[section]?.includes(dialect) === true,
  }
})

/** The dialects each view opens on, by the planted marks and reroutes. */
function opened() {
  for (const section of Object.keys(marks.table)) {
    marks.start[section] = ["c7", "c8"].filter(
      (dialect) =>
        marks.table[section]?.includes(dialect) === true ||
        marks.rerouted[section]?.includes(dialect) === true,
    )
  }
}

/** Today's marks and reroutes as they are. */
function today() {
  Object.assign(marks.table, marks.real)
  Object.assign(marks.rerouted, marks.realRerouted)
  opened()
}

/**
 * The marks before C2, every route of one engine Camunda 7's alone and none rerouted, the routes
 * of `sections` serving Camunda 8 besides.
 */
function plant(...sections: CockpitSection[]) {
  for (const [section, dialects] of Object.entries(marks.real)) {
    marks.table[section] = section === "board" || section === "landing" ? dialects : ["c7"]
  }
  for (const section of sections) marks.table[section] = ["c7", "c8"]
  for (const section of Object.keys(marks.rerouted)) marks.rerouted[section] = []
  opened()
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
  it("today's marks: it opens the overview, which reads the cluster, and takes `engine`", async () => {
    today()
    const { runtime, handler, input, description, enumOf } = cockpitOnCluster()
    expect(enumOf("view")).toEqual([
      "overview",
      "incidents",
      "cluster-detail",
      "process-detail",
      "process-instances",
      "instance-detail",
      "incident-detail",
      "jobs",
      "history",
      "board",
      "landing",
    ])
    expect(enumOf("engine")).toEqual(["c8"])
    expect(description).toContain("by default the overview")
    expect(input.safeParse({ engine: "c8" }).success).toBe(true)
    expect(dataOf(await handler({}))).toMatchObject({
      engineId: "c8",
      start: { view: { section: "overview" } },
    })
    expect(runtime).toHaveBeenCalled()
  })

  it("the marks before C2: it opens the landing and takes no `engine`", async () => {
    plant()
    const { handler, input, description, enumOf } = cockpitOnCluster()
    expect(enumOf("view")).toEqual(["board", "landing"])
    expect(input.shape.engine).toBeUndefined()
    expect(description).toContain("landing (the default)")
    expect(dataOf(await handler({}))).toMatchObject({ start: { view: { section: "landing" } } })
  })

  it("the overview alone serving them: it opens there, takes `engine`, and names no view it lacks", async () => {
    plant("overview")
    const { handler, input, description, enumOf } = cockpitOnCluster()
    expect(enumOf("view")).toEqual(["overview", "board", "landing"])
    expect(enumOf("engine")).toEqual(["c8"])
    expect(description).toContain("by default the overview")
    expect(description).not.toMatch(/instance-detail|history/)
    // Without `view` the overview takes `engine`, which the landing would refuse.
    expect(input.safeParse({ engine: "c8" }).success).toBe(true)
    expect(dataOf(await handler({}))).toMatchObject({ start: { view: { section: "overview" } } })
  })

  it("an instance and its history serving them, not the overview: the landing stays the default", async () => {
    plant("instance-detail", "history")
    const { handler, input, description, enumOf } = cockpitOnCluster()
    expect(enumOf("view")).toEqual(["instance-detail", "history", "board", "landing"])
    expect(enumOf("engine")).toEqual(["c8"])
    expect(description).toContain("landing (the default)")
    expect(description).toContain("instance-detail shows a running or ended instance")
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

  // A key names the process, its instances and its jobs; where a route's mark leaves a cluster out,
  // as the jobs' did before J4 of #841, its description names no view the enum lacks.
  it("an id's description names only the routes it is offered for: the process's key, not the jobs'", () => {
    plant("overview", "process-detail")
    const { input, enumOf } = cockpitOnCluster()
    const described = (key: string) => (input.shape[key] as z.ZodType).description
    expect(enumOf("view")).toEqual(["overview", "process-detail", "board", "landing"])
    expect(described("processDefinitionKey")).toBe("process-detail (required).")
    expect(described("focus")).toBe(
      "process-detail: focus on its incidents; if none, list processes that have some.",
    )
    plant("overview", "process-detail", "jobs")
    expect((cockpitOnCluster().input.shape.processDefinitionKey as z.ZodType).description).toBe(
      "process-detail (required), jobs.",
    )
  })
})
