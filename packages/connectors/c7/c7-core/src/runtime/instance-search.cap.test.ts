import {
  DefinitionId,
  ElementId,
  InstanceId,
  type InstanceFilter,
  IsoTimestamp,
  PageCursor,
  RuntimeError,
} from "@miragon/pulse-engine-core"
import { describe, expect, it } from "vitest"
import { type FakeCall, fakePort, type Route } from "../testing/fake-port.js"
import { C7Runtime } from "./c7-runtime.js"
import { InstanceSearch } from "./instance-search.js"

/**
 * A version with 12,000 running instances with an open incident, more than the runtime's listing
 * reads (5,000, ten requests of 500), and 3,000 running without one. The ids sort as the instances
 * started, `f00000` the oldest with an incident, so the listing by id reads the oldest 5,000 of
 * them; every second one waits at Activity_Pay.
 */
const VERSION = DefinitionId("order:1:a")
const FAILING = 12_000
const FINE = 3000

function idOf(prefix: string, at: number): string {
  return `${prefix}${String(at).padStart(5, "0")}`
}

interface Row {
  readonly id: string
  readonly startTime: string
  readonly atPay: boolean
}

function startOf(at: number): IsoTimestamp {
  return IsoTimestamp(new Date(Date.UTC(2026, 9, 1) + at * 1000).toISOString())
}

function rowOf(prefix: string, at: number): Row {
  const started = startOf(at).replace("Z", "+0000")
  return { id: idOf(prefix, at), startTime: started, atPay: at % 2 === 0 }
}

const WITH_INCIDENT = Array.from({ length: FAILING }, (_, at) => rowOf("f", at))
const WITHOUT = Array.from({ length: FINE }, (_, at) => rowOf("g", at))
const FAILING_IDS = new Set(WITH_INCIDENT.map((row) => row.id))
/** The history, newest first and then by id, as the history's query sorts it. */
const HISTORY = [...WITH_INCIDENT, ...WITHOUT].sort(
  (left, right) => right.startTime.localeCompare(left.startTime) || left.id.localeCompare(right.id),
)

interface HistoryBody {
  readonly processInstanceIds?: readonly string[]
  readonly activityIdIn?: readonly string[]
  readonly startedAfter?: string
}

function matching(body: HistoryBody): Row[] {
  const ids = body.processInstanceIds === undefined ? undefined : new Set(body.processInstanceIds)
  return HISTORY.filter(
    (row) =>
      (ids?.has(row.id) ?? true) &&
      (body.activityIdIn === undefined || row.atPay) &&
      (body.startedAfter === undefined || row.startTime >= body.startedAfter),
  )
}

function historicRow(row: Row) {
  return {
    id: row.id,
    processDefinitionId: VERSION,
    processDefinitionKey: "order",
    processDefinitionVersion: 1,
    state: "ACTIVE",
    startTime: row.startTime,
  }
}

/** The runtime's instances with an incident: a page of them by id, or the flags of named ids. */
const runtime: Route = ({ query }) => {
  const named = query.processInstanceIds
  if (named !== undefined) {
    return named
      .split(",")
      .filter((id) => FAILING_IDS.has(id))
      .map((id) => ({ id, definitionId: VERSION }))
  }
  const first = Number(query.firstResult)
  return WITH_INCIDENT.slice(first, first + Number(query.maxResults)).map((row) => ({
    id: row.id,
    definitionId: VERSION,
  }))
}

const ROUTES: Readonly<Record<string, Route>> = {
  getProcessInstances: runtime,
  getProcessInstancesCount: () => ({ count: FAILING }),
  queryHistoricProcessInstances: ({ query, body }) => {
    const first = Number(query.firstResult)
    return matching(body as HistoryBody)
      .slice(first, first + Number(query.maxResults))
      .map((row) => historicRow(row))
  },
  queryHistoricProcessInstancesCount: ({ body }) => ({
    count: matching(body as HistoryBody).length,
  }),
}

function searchOver() {
  const port = fakePort(ROUTES)
  return { port, search: new InstanceSearch(port) }
}

function callsTo(calls: readonly FakeCall[], operationId: string): FakeCall[] {
  return calls.filter((call) => call.operationId === operationId)
}

/** How many ids each request to the history carried; none for a query without ids. */
function historyIdsPerRequest(calls: readonly FakeCall[]): (number | undefined)[] {
  return calls
    .filter((call) => call.operationId.startsWith("queryHistoricProcessInstances"))
    .map((call) => (call.input.body as HistoryBody).processInstanceIds?.length)
}

const PAGE = { limit: 50 } as const

const RUNNING_WITH_INCIDENT: InstanceFilter = {
  definitionId: VERSION,
  lifecycle: "running",
  withIncident: true,
}

describe("InstanceSearch past the runtime's listing of 5,000 instances with an incident", () => {
  it("pages the newest first of those it listed, in ten runtime and ten history requests", async () => {
    const { port, search } = searchOver()

    const page = await search.search(RUNNING_WITH_INCIDENT, { limit: 50 })

    const listed = WITH_INCIDENT.slice(0, 5000)
    expect(page.items.map((item) => item.id)).toStrictEqual(
      [...listed]
        .reverse()
        .slice(0, 50)
        .map((row) => row.id),
    )
    expect(page.items.every((item) => item.hasIncident)).toBe(true)
    expect(page.next).toBe("50")
    expect(page.part).toBe(true)
    expect(callsTo(port.calls, "getProcessInstances")).toHaveLength(10)
    expect(historyIdsPerRequest(port.calls)).toStrictEqual(Array.from({ length: 10 }, () => 500))
  })

  it("ends its pages with the 5,000 it listed", async () => {
    const { search } = searchOver()

    const last = await search.search(RUNNING_WITH_INCIDENT, {
      limit: 50,
      after: PageCursor("4950"),
    })

    expect(last.items.map((item) => item.id).at(-1)).toBe("f00000")
    expect(last.next).toBeUndefined()
    expect(last.part).toBe(true)
  })

  it("names no page a part where it lists nothing of the runtime's", async () => {
    const { port, search } = searchOver()

    const without = await search.search({ definitionId: VERSION, withIncident: false }, PAGE)
    const all = await search.search({ definitionId: VERSION, lifecycle: "running" }, PAGE)

    expect([without.part, all.part]).toStrictEqual([undefined, undefined])
    expect(without.items.every((item) => !item.hasIncident)).toBe(true)
    expect(callsTo(port.calls, "getProcessInstancesCount")).toHaveLength(0)
  })

  it("counts exactly where the runtime counts the filter whole, in one runtime count", async () => {
    const { port, search } = searchOver()

    expect(await search.count(RUNNING_WITH_INCIDENT)).toStrictEqual({ count: FAILING })
    expect(port.calls.map((call) => call.operationId)).toStrictEqual(["getProcessInstancesCount"])
  })

  it("counts at an element at least the history's count of those it listed", async () => {
    const { port, search } = searchOver()

    const counted = await search.count({
      ...RUNNING_WITH_INCIDENT,
      activeElementId: ElementId("Activity_Pay"),
    })

    expect(counted).toStrictEqual({ count: 2500, atLeast: true })
    expect(callsTo(port.calls, "getProcessInstances")).toHaveLength(10)
    expect(historyIdsPerRequest(port.calls)).toStrictEqual(Array.from({ length: 10 }, () => 500))
  })

  it("counts those without at least the history's count less the runtime's, listing nothing", async () => {
    const { port, search } = searchOver()

    const counted = await search.count({ definitionId: VERSION, withIncident: false })

    expect(counted).toStrictEqual({ count: FINE, atLeast: true })
    expect(callsTo(port.calls, "getProcessInstances")).toHaveLength(0)
    expect(callsTo(port.calls, "getProcessInstancesCount")).toHaveLength(1)
    expect(historyIdsPerRequest(port.calls)).toStrictEqual([undefined])
  })

  it("never counts those without at an element above the truth, nor below 0", async () => {
    const { port, search } = searchOver()

    const counted = await search.count({
      definitionId: VERSION,
      withIncident: false,
      activeElementId: ElementId("Activity_Pay"),
    })

    // 7,500 at the element, 6,000 of them with an incident: 1,500 without, the bound says 0.
    expect(counted).toStrictEqual({ count: 0, atLeast: true })
    expect(callsTo(port.calls, "getProcessInstances")).toHaveLength(0)
  })

  it("flags the instances a filter names by their ids, exact past the listing's stop", async () => {
    const { port, search } = searchOver()
    const instanceIds = [idOf("f", 11_999), idOf("g", 7), idOf("f", 6)].map((id) => InstanceId(id))

    expect(await search.count({ ...RUNNING_WITH_INCIDENT, instanceIds })).toStrictEqual({
      count: 2,
    })
    expect(
      await search.count({ definitionId: VERSION, withIncident: false, instanceIds }),
    ).toStrictEqual({ count: 1 })
    const page = await search.search({ ...RUNNING_WITH_INCIDENT, instanceIds }, { limit: 5 })
    expect(page.items.map((item) => item.id)).toStrictEqual(["f11999", "f00006"])
    expect(page.part).toBeUndefined()
    expect(
      callsTo(port.calls, "getProcessInstances").every(
        (call) => call.input.query.processInstanceIds !== undefined,
      ),
    ).toBe(true)
  })
})

describe("InstanceSearch in a time window past the listing's stop", () => {
  it("counts those with an incident at least the history's count of those it listed in the window", async () => {
    const { search } = searchOver()

    const counted = await search.count({ ...RUNNING_WITH_INCIDENT, startedAfter: startOf(4000) })

    // 8,000 with an incident started in the window, 1,000 of the oldest 5,000 the runtime listed.
    expect(counted).toStrictEqual({ count: 1000, atLeast: true })
  })

  it("counts those without at least the window's history count less the scope's whole runtime count, never below 0", async () => {
    const { search } = searchOver()

    const counted = await search.count({
      definitionId: VERSION,
      withIncident: false,
      startedAfter: startOf(2000),
    })

    // 1,000 without and 10,000 with an incident started in the window, 12,000 with one in the
    // scope: the bound says 0.
    expect(counted).toStrictEqual({ count: 0, atLeast: true })
  })
})

describe("C7Runtime past the listing's stop", () => {
  it("counts the runtime's whole count exactly and names its pages with incident a part", async () => {
    const failureOf = (error: unknown) => new RuntimeError("unreachable", String(error))
    const runtime = C7Runtime.over(fakePort(ROUTES), { failureOf })

    expect(await runtime.countInstances(RUNNING_WITH_INCIDENT)).toStrictEqual({ count: FAILING })
    expect(
      await runtime.countInstances({
        ...RUNNING_WITH_INCIDENT,
        activeElementId: ElementId("Activity_Pay"),
      }),
    ).toStrictEqual({ count: 2500, atLeast: true })
    expect(
      await runtime.countInstances({ definitionId: VERSION, lifecycle: "running" }),
    ).toStrictEqual({ count: FAILING + FINE })
    expect((await runtime.searchInstances(RUNNING_WITH_INCIDENT, PAGE)).part).toBe(true)
  })
})
