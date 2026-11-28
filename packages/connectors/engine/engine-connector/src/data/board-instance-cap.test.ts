/**
 * A board over a Camunda 7 engine past the 5,000 instances with an incident its runtime lists of a
 * scope (owner decision 2026-11-28, #691 W2-1), built as the board feed and engine_get_board build
 * it (BoardBuilder, BoardJson) over c7-core's C7Runtime on a fake port: a counter with incident
 * keeps the runtime's exact count, so its threshold still decides; a list with incident says its
 * engine listed a part (`part`, its JSON's too); a count without incident counts first and lists
 * nothing past the stop.
 */

import { BoardParser, type InstanceListData as BoardInstanceList } from "@miragon/pulse-board"
import { BoardBuilder, BoardJson, type BoardReads } from "@miragon/pulse-board/builder"
import { C7Runtime } from "@miragon/pulse-c7-core/runtime"
import { type FakeCall, fakePort, type Route } from "@miragon/pulse-c7-core/testing"
import { RuntimeError } from "@miragon/pulse-engine-core"
import { describe, expect, it } from "vitest"

const VERSION = "order:1:a"
const FAILING = 12_000
const FINE = 3000

/** The instances with an incident, `f00000` the oldest, then those without, newest first. */
const WITH_INCIDENT = Array.from({ length: FAILING }, (_, at) => `f${String(at).padStart(5, "0")}`)
const HISTORY = [
  ...WITH_INCIDENT,
  ...Array.from({ length: FINE }, (_, at) => `g${String(at).padStart(5, "0")}`),
].reverse()
const FAILING_IDS = new Set(WITH_INCIDENT)

function historicRow(id: string) {
  return {
    id,
    processDefinitionId: VERSION,
    processDefinitionKey: "order",
    processDefinitionVersion: 1,
    state: "ACTIVE",
    startTime: "2026-10-01T00:00:00.000+0000",
  }
}

function inHistory(body: unknown): string[] {
  const ids = (body as { readonly processInstanceIds?: readonly string[] }).processInstanceIds
  return ids === undefined ? HISTORY : HISTORY.filter((id) => ids.includes(id))
}

const runtime: Route = ({ query }) => {
  const named = query.processInstanceIds
  if (named !== undefined) {
    return named
      .split(",")
      .filter((id) => FAILING_IDS.has(id))
      .map((id) => ({ id, definitionId: VERSION }))
  }
  const first = Number(query.firstResult)
  return WITH_INCIDENT.slice(first, first + Number(query.maxResults)).map((id) => ({
    id,
    definitionId: VERSION,
  }))
}

const ROUTES: Readonly<Record<string, Route>> = {
  getProcessInstances: runtime,
  getProcessInstancesCount: () => ({ count: FAILING }),
  queryHistoricProcessInstances: ({ query, body }) => {
    const first = Number(query.firstResult)
    return inHistory(body)
      .slice(first, first + Number(query.maxResults))
      .map((id) => historicRow(id))
  },
  queryHistoricProcessInstancesCount: ({ body }) => ({ count: inHistory(body).length }),
}

/** The board's reads: C7Runtime over the fake port for the instances, the engine itself stubbed. */
function readsOver(): { readonly reads: BoardReads; readonly calls: readonly FakeCall[] } {
  const port = fakePort(ROUTES)
  const c7 = C7Runtime.over(port, {
    failureOf: (error) => new RuntimeError("unreachable", String(error)),
  })
  const reads: BoardReads = {
    describeEngine: () => Promise.resolve({ product: "Operaton", version: "2.1.5" }),
    listDefinitions: () => Promise.resolve([]),
    countInstances: (filter) => c7.countInstances(filter),
    searchInstances: (filter, page) => c7.searchInstances(filter, page),
    getDiagramXml: () => Promise.resolve(undefined),
    getElementStatistics: () => Promise.resolve([]),
    searchIncidents: () => Promise.resolve({ items: [] }),
  }
  return { reads, calls: port.calls }
}

const BOARD = BoardParser.parse(
  JSON.stringify({
    title: "Orders",
    engines: ["prod"],
    rows: [
      {
        row: [
          { widget: "counter", props: { filter: { withIncident: true }, warnAbove: 6000 } },
          { widget: "counter", props: { filter: { withIncident: false } } },
          { widget: "instanceList", props: { filter: { withIncident: true } } },
        ],
      },
    ],
  }),
)

async function built() {
  if (!("board" in BOARD)) throw new Error(JSON.stringify(BOARD.problems))
  const { reads, calls } = readsOver()
  const model = await BoardBuilder.build(BOARD.board, [{ name: "prod", reads }])
  const failureOf = () => ({ code: "unreachable", message: "" })
  return { calls, data: BoardJson.of(model, { failureOf, notes: [] }) }
}

describe("a board past the Camunda 7 listing of 5,000 instances with an incident", () => {
  it("keeps the runtime's exact count with incident, so a threshold above the stop warns", async () => {
    const { data } = await built()
    const [withCounter, withoutCounter] = data.rows[0] ?? []

    expect(withCounter?.kind === "counter" && withCounter.readings).toStrictEqual([
      { engine: "prod", count: { count: FAILING }, above: true },
    ])
    expect(withoutCounter?.kind === "counter" && withoutCounter.readings).toStrictEqual([
      { engine: "prod", count: { count: FINE, atLeast: true } },
    ])
  })

  it("says the list with incident holds a part, beside its exact total", async () => {
    const { data } = await built()
    const list = data.rows[0]?.[2] as BoardInstanceList | undefined

    expect(list?.groups.map(({ engine, part, total }) => ({ engine, part, total }))).toStrictEqual([
      { engine: "prod", part: true, total: { count: FAILING } },
    ])
    expect(list?.groups[0]?.instances).toHaveLength(50)
  })

  it("lists once, for the list, and sends no listing whose ids are thrown away", async () => {
    const { calls } = await built()
    const sent = (operationId: string) =>
      calls.filter((call) => call.operationId === operationId).length

    expect(sent("getProcessInstances")).toBe(10)
    expect(sent("getProcessInstancesCount")).toBe(2)
  })
})
