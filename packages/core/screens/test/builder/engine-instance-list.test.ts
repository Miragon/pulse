import {
  DefinitionId,
  InstanceId,
  IsoTimestamp,
  type InstanceFilter,
  type PageRequest,
} from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { InstanceList, ScreenJson, type InstanceListReads } from "../../src/builder/index.js"
import { WORLD_SCREENS } from "../../src/testing/index.js"
import { Processes } from "./support/processes.js"
import { ScreenWorld } from "./support/world.js"

interface Asked {
  readonly reads: InstanceListReads
  readonly searches: (readonly [InstanceFilter, PageRequest])[]
  readonly counts: InstanceFilter[]
}

function asked(): Asked {
  const runtime = ScreenWorld.world()
  const searches: (readonly [InstanceFilter, PageRequest])[] = []
  const counts: InstanceFilter[] = []
  return {
    searches,
    counts,
    reads: {
      searchInstances: (filter, page) => {
        searches.push([filter, page])
        return runtime.searchInstances(filter, page)
      },
      countInstances: (filter) => {
        counts.push(filter)
        return runtime.countInstances(filter)
      },
    },
  }
}

const now = () => ScreenWorld.AS_OF

describe("the instance list of the whole engine, without a version", () => {
  test("asks the engine with no version in the search and in each scope's count", async () => {
    const { reads, searches, counts } = asked()

    await InstanceList.readEngine(
      "conformance",
      { filter: { scope: "running", elementId: "Activity_ReviewOrder" } },
      reads,
      now,
    )

    expect(searches).toStrictEqual([
      [{ lifecycle: "running", activeElementId: "Activity_ReviewOrder" }, { limit: 50 }],
    ])
    expect(counts).toStrictEqual([
      { lifecycle: "running", activeElementId: "Activity_ReviewOrder" },
      { lifecycle: "running", withIncident: true, activeElementId: "Activity_ReviewOrder" },
      { lifecycle: "ended", activeElementId: "Activity_ReviewOrder" },
    ])
  })

  test("names each row's version and no version of its own, its counts the engine's", async () => {
    const model = await InstanceList.readEngine(
      "conformance",
      { filter: { scope: "all" } },
      asked().reads,
      now,
    )

    const data = ScreenJson.engineInstanceList(model)

    expect(data).not.toHaveProperty("definitionId")
    expect(data.counts).toStrictEqual({ running: 5, withIncident: 3, ended: 1, all: 6 })
    const versions = data.rows.map((row) => [row.definition.bpmnProcessId, row.definition.version])
    expect(versions.sort()).toStrictEqual([
      ["pulse-dispatch", 1],
      ["pulse-label", 1],
      ["pulse-order", 1],
      ["pulse-order", 1],
      ["pulse-order", 1],
      ["pulse-order", 2],
    ])
    const orderOne = data.rows.filter(
      (row) => row.definition.id === WORLD_SCREENS.instanceList.definitionId,
    )
    expect(orderOne.map(({ id, state, hasIncident }) => [id, state, hasIncident])).toStrictEqual(
      WORLD_SCREENS.instanceList.rows.map(({ id, state, hasIncident }) => [id, state, hasIncident]),
    )
  })

  test("keeps a version's list as it was: its version first, its rows without one each", () => {
    const row = {
      id: InstanceId("i-1"),
      definition: Processes.definition(2),
      state: "running",
      hasIncident: false,
      startedAt: IsoTimestamp("2026-11-19T08:00:00.000Z"),
    } as const
    const facts = {
      engine: "prod-a",
      asOf: Processes.AS_OF,
      page: { items: [row] },
      counts: undefined,
      refusedVariableConditions: [],
    }

    const version = ScreenJson.instanceList(
      InstanceList.of({ ...facts, definitionId: DefinitionId("order:2") }),
    )
    const engine = ScreenJson.engineInstanceList(InstanceList.ofEngine(facts))

    expect(Object.keys(version)).toStrictEqual([
      "engine",
      "asOf",
      "definitionId",
      "rows",
      "next",
      "counts",
      "refusedVariableConditions",
    ])
    expect(version.rows).toStrictEqual([
      { id: "i-1", state: "running", hasIncident: false, startedAt: "2026-11-19T08:00:00.000Z" },
    ])
    expect(engine.rows).toStrictEqual([
      {
        id: "i-1",
        definition: { id: "order:2", bpmnProcessId: "order", version: 2 },
        state: "running",
        hasIncident: false,
        startedAt: "2026-11-19T08:00:00.000Z",
      },
    ])
  })
})
