import { BpmnProcessId, IsoTimestamp } from "@miragon/pulse-engine-core"
import { describe, expect, it } from "vitest"
import { type FakeCall, fakePort, type Route } from "../testing/fake-port.js"
import { historicQueryOf } from "./instance-query.js"
import { InstanceSearch } from "./instance-search.js"

const ORDER = BpmnProcessId("order")
const FROM = IsoTimestamp("2026-12-01T00:00:00Z")
const UNTIL = IsoTimestamp("2026-12-02T00:00:00Z")

function searchOver(routes: Readonly<Record<string, Route>>) {
  const port = fakePort(routes)
  return { port, search: new InstanceSearch(port) }
}

function sent(calls: readonly FakeCall[]): string[] {
  return calls.map((call) => call.operationId)
}

function bodyOf(call: FakeCall | undefined): string {
  return JSON.stringify(call?.input.body)
}

describe("historicQueryOf with a time window", () => {
  it("asks the history for the starts from the after bound through the millisecond before the before bound", () => {
    expect(historicQueryOf({ startedAfter: FROM, startedBefore: UNTIL })).toStrictEqual({
      startedAfter: "2026-12-01T00:00:00.000+0000",
      startedBefore: "2026-12-01T23:59:59.999+0000",
    })
  })

  it("asks for the ends by the history's finished bounds, after every other filter", () => {
    expect(
      JSON.stringify(
        historicQueryOf({
          bpmnProcessId: ORDER,
          lifecycle: "ended",
          endedAfter: FROM,
          endedBefore: UNTIL,
        }),
      ),
    ).toBe(
      '{"processDefinitionKey":"order","finished":true,"finishedAfter":"2026-12-01T00:00:00.000+0000","finishedBefore":"2026-12-01T23:59:59.999+0000"}',
    )
  })
})

describe("InstanceSearch with a time window", () => {
  it("counts the instances with an incident of a window over the runtime's ids, never by the runtime's count of its scope", async () => {
    const { port, search } = searchOver({
      getProcessInstances: () => [{ id: "p1", definitionId: "order:1:a" }],
      queryHistoricProcessInstancesCount: () => ({ count: 0 }),
    })

    expect(
      await search.count({
        bpmnProcessId: ORDER,
        lifecycle: "running",
        withIncident: true,
        startedAfter: FROM,
      }),
    ).toStrictEqual({ count: 0 })
    expect(sent(port.calls)).toStrictEqual([
      "getProcessInstances",
      "queryHistoricProcessInstancesCount",
    ])
    expect(bodyOf(port.calls[1])).toBe(
      '{"processDefinitionKey":"order","processInstanceIds":["p1"],"unfinished":true,"startedAfter":"2026-12-01T00:00:00.000+0000"}',
    )
  })

  it("lists the instances of a window from the history's rows of its bounds", async () => {
    const { port, search } = searchOver({
      queryHistoricProcessInstances: () => [],
      getProcessInstances: () => [],
      getProcessDefinitions: () => [],
    })

    expect(await search.search({ endedBefore: UNTIL }, { limit: 2 })).toStrictEqual({ items: [] })
    expect(bodyOf(port.calls[0])).toBe(
      '{"finishedBefore":"2026-12-01T23:59:59.999+0000","sorting":[{"sortBy":"startTime","sortOrder":"desc"},{"sortBy":"instanceId","sortOrder":"asc"}]}',
    )
  })
})
