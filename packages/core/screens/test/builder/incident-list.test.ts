import {
  DefinitionId,
  PageCursor,
  RuntimeError,
  type IncidentFilter,
  type PageRequest,
  type ProcessRuntime,
} from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { IncidentList, ScreenJson, type IncidentListReads } from "../../src/builder/index.js"
import { WORLD_SCREENS } from "../../src/testing/index.js"
import { ScreenWorld } from "./support/world.js"

const ORDER_1 = DefinitionId("pulse-order:1")

interface Counted {
  readonly reads: IncidentListReads
  readonly searches: (readonly [IncidentFilter, PageRequest])[]
  readonly listed: number[]
}

function counted(runtime: ProcessRuntime): Counted {
  const searches: (readonly [IncidentFilter, PageRequest])[] = []
  const listed: number[] = []
  return {
    searches,
    listed,
    reads: {
      searchIncidents: (filter, page) => {
        searches.push([filter, page])
        return runtime.searchIncidents(filter, page)
      },
      listDefinitions: () => {
        listed.push(searches.length)
        return runtime.listDefinitions()
      },
    },
  }
}

describe("the incident list's reads", () => {
  test("read a page of 50 of the whole engine and its processes once, the time asked once first", async () => {
    const { reads, searches, listed } = counted(ScreenWorld.world())
    const times: number[] = []

    await IncidentList.read("conformance", {}, reads, () => {
      times.push(searches.length + listed.length)
      return ScreenWorld.AS_OF
    })

    expect(times).toEqual([0])
    expect(searches).toStrictEqual([[{}, { limit: 50 }]])
    expect(listed).toHaveLength(1)
  })

  test("read a version's page by its id and no process, so a version's list counts nothing", async () => {
    const { reads, searches, listed } = counted(ScreenWorld.world())

    const model = await IncidentList.read(
      "conformance",
      { definitionId: ORDER_1 },
      reads,
      () => ScreenWorld.AS_OF,
    )

    expect(searches).toStrictEqual([[{ definitionId: ORDER_1 }, { limit: 50 }]])
    expect(listed).toEqual([])
    expect(model).toMatchObject({ definitionId: ORDER_1, processes: undefined, totals: undefined })
    expect(model.rows.map(({ elementId }) => elementId)).toEqual(["Activity_ChargePayment"])
  })

  test("read a later page after its cursor and no process there", async () => {
    const { reads, searches, listed } = counted(ScreenWorld.world())
    const after = PageCursor("1")

    const model = await IncidentList.read("conformance", { after }, reads, () => ScreenWorld.AS_OF)

    expect(searches).toStrictEqual([[{}, { limit: 50, after }]])
    expect(listed).toEqual([])
    expect(model.processes).toBeUndefined()
    expect(model.rows).toHaveLength(1)
  })

  test("say which requests read the processes: the whole engine's first page alone", () => {
    expect(IncidentList.readsProcesses({})).toBe(true)
    expect(IncidentList.readsProcesses({ definitionId: ORDER_1 })).toBe(false)
    expect(IncidentList.readsProcesses({ after: PageCursor("50") })).toBe(false)
  })

  test("fail as the search or the processes fail: both are the list", async () => {
    const failure = new RuntimeError("unreachable", "down")
    const search = ScreenWorld.world({ searchIncidents: () => Promise.reject(failure) })
    const processes = ScreenWorld.world({ listDefinitions: () => Promise.reject(failure) })

    for (const reads of [search, processes]) {
      await expect(
        IncidentList.read("conformance", {}, reads, () => ScreenWorld.AS_OF),
      ).rejects.toBe(failure)
    }
  })

  test("give the kit world's list: its root incidents, never the copy at a call activity", async () => {
    const expected = WORLD_SCREENS.incidentList

    const model = await IncidentList.read(
      expected.engine,
      {},
      ScreenWorld.world(),
      () => new Date(expected.asOf),
    )

    expect(ScreenJson.incidentList(model)).toStrictEqual(expected)
  })
})

describe("the incident list's processes", () => {
  const facts = (definitions: Parameters<typeof IncidentList.of>[0]["definitions"]) =>
    IncidentList.of({
      engine: "prod-a",
      asOf: ScreenWorld.AS_OF,
      page: { items: [] },
      definitions,
    })

  test("hold only the processes with an open root incident, the most first, ties by their rank", () => {
    const model = facts([
      ScreenWorld.summary("quiet", { running: 9, withIncident: 0 }),
      ScreenWorld.summary("caller", { running: 4, withIncident: 2, incidents: 0 }),
      ScreenWorld.summary("few", { running: 1, withIncident: 1, incidents: 1 }),
      ScreenWorld.summary("busy", { running: 7, withIncident: 1, incidents: 1 }),
      ScreenWorld.summary("many", { running: 2, withIncident: 2, incidents: 5 }),
      ScreenWorld.summary("failing", { running: 1, withIncident: 3, incidents: 1 }),
    ])

    expect(model.processes?.map(({ latest }) => latest.bpmnProcessId)).toEqual([
      "many",
      "failing",
      "busy",
      "few",
    ])
    expect(model.totals).toStrictEqual({ processes: 4, incidents: 8, incidentsAtLeast: false })
  })

  test("sum a lower bound into a lower bound, and none where no process holds an incident", () => {
    const stopped = facts([
      ScreenWorld.summary("capped", {
        running: 20_000,
        withIncident: 12_000,
        incidents: 10_000,
        incidentsAtLeast: true,
      }),
      ScreenWorld.summary("exact", { running: 3, withIncident: 1, incidents: 2 }),
    ])
    const calm = facts([ScreenWorld.summary("quiet", { running: 9, withIncident: 0 })])

    expect(stopped.totals).toStrictEqual({
      processes: 2,
      incidents: 10_002,
      incidentsAtLeast: true,
    })
    expect(calm.processes).toEqual([])
    expect(calm.totals).toStrictEqual({ processes: 0, incidents: 0, incidentsAtLeast: false })
  })

  test("are none where the list read no process, and the rows keep the page's cursor and part", () => {
    const model = IncidentList.of({
      engine: "prod-a",
      asOf: ScreenWorld.AS_OF,
      page: { items: [], next: PageCursor("50"), part: true },
      definitions: undefined,
    })

    expect(model).toMatchObject({
      processes: undefined,
      totals: undefined,
      rows: [],
      next: "50",
      part: true,
    })
    expect(facts([]).part).toBe(false)
  })
})
