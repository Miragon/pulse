import {
  DefinitionId,
  type Incident,
  type IncidentFilter,
  IsoTimestamp,
  type PageRequest,
  type ProcessRuntime,
} from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import {
  IncidentList,
  type IncidentListFilter,
  type IncidentListReads,
} from "../../src/builder/index.js"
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

const read = (reads: IncidentListReads, filter: IncidentListFilter, definitionId?: DefinitionId) =>
  IncidentList.read(
    "conformance",
    { ...(definitionId === undefined ? {} : { definitionId }), filter },
    reads,
    () => ScreenWorld.AS_OF,
  )

const ids = (rows: readonly Incident[]) => rows.map(({ id }) => id)

const UNSET_FIELDS_AS_PLAIN_JAVASCRIPT_PASSES_THEM = {
  instanceId: undefined,
  elementId: undefined,
  type: undefined,
  createdAfter: undefined,
  createdBefore: undefined,
} as unknown as IncidentListFilter

const later = (at: string, ms: number) => IsoTimestamp(new Date(Date.parse(at) + ms).toISOString())

function holdsEveryField(incident: Incident, filter: IncidentListFilter): boolean {
  const at = Date.parse(incident.createdAt)
  const { instanceId, elementId, type, createdAfter, createdBefore } = filter
  return (
    (instanceId === undefined || incident.instanceId === instanceId) &&
    (elementId === undefined || incident.elementId === elementId) &&
    (type === undefined || incident.type === type) &&
    (createdAfter === undefined || at >= Date.parse(createdAfter)) &&
    (createdBefore === undefined || at < Date.parse(createdBefore))
  )
}

describe("the incident list narrowed by its filter", () => {
  test("ask the search for the filter within the scope, and read no process", async () => {
    const { reads, searches, listed } = counted(ScreenWorld.world())
    const filter: IncidentListFilter = { type: "failedJob" }

    const model = await read(reads, filter, ORDER_1)
    const engine = await read(reads, filter)

    expect(searches).toStrictEqual([
      [{ definitionId: ORDER_1, type: "failedJob" }, { limit: 50 }],
      [{ type: "failedJob" }, { limit: 50 }],
    ])
    expect(listed).toEqual([])
    expect([model.processes, model.totals, engine.processes, engine.totals]).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ])
  })

  test("say the whole engine's first page reads its processes only where no field narrows it", () => {
    const window = { createdAfter: IsoTimestamp("2026-11-19T08:00:00.000Z") }

    expect(IncidentList.readsProcesses({})).toBe(true)
    expect(IncidentList.readsProcesses({ filter: {} })).toBe(true)
    expect(IncidentList.readsProcesses({ filter: { type: "failedJob" } })).toBe(false)
    expect(IncidentList.readsProcesses({ filter: window })).toBe(false)
    expect(IncidentList.readsProcesses({ definitionId: ORDER_1, filter: {} })).toBe(false)
  })

  test("say a filter whose fields are all undefined narrows nothing, one given field narrows", () => {
    expect(
      IncidentList.readsProcesses({ filter: UNSET_FIELDS_AS_PLAIN_JAVASCRIPT_PASSES_THEM }),
    ).toBe(true)
    expect(
      IncidentList.readsProcesses({
        filter: { ...UNSET_FIELDS_AS_PLAIN_JAVASCRIPT_PASSES_THEM, type: "failedJob" },
      }),
    ).toBe(false)
  })

  test("read a filter of undefined fields as the unfiltered list, its processes beside", async () => {
    const reads = ScreenWorld.world()

    const plain = await read(reads, {})
    const unset = await read(reads, UNSET_FIELDS_AS_PLAIN_JAVASCRIPT_PASSES_THEM)

    expect(ids(unset.rows)).toEqual(ids(plain.rows))
    expect(unset.processes).toEqual(plain.processes)
    expect(unset.totals).toEqual(plain.totals)
    expect(plain.processes?.length).toBeGreaterThan(0)
  })

  test("give a filtered page that equals the unfiltered rows filtered, for every field", async () => {
    const reads = ScreenWorld.world()
    const every = (await read(reads, {})).rows
    const [first] = every
    if (first === undefined) throw new Error("the kit's world lists no incident")
    const filters: IncidentListFilter[] = [
      { instanceId: first.instanceId },
      { elementId: first.elementId },
      { type: first.type },
      { type: "pulse-no-such-type" },
      { createdAfter: first.createdAt },
      { createdAfter: later(first.createdAt, 1) },
      { createdBefore: first.createdAt },
      { createdBefore: later(first.createdAt, 1) },
      { elementId: first.elementId, type: first.type, createdBefore: later(first.createdAt, 1) },
    ]

    for (const filter of filters) {
      const filtered = await read(reads, filter)
      const expected = every.filter((incident) => holdsEveryField(incident, filter))
      expect(ids(filtered.rows), JSON.stringify(filter)).toEqual(ids(expected))
    }
    expect(every.length).toBeGreaterThan(1)
  })
})
