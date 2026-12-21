/**
 * The count by variable conditions where a surface caps it (`variableCountMost`): one row read past
 * the cap first, the cap as a lower bound and no count where the history holds that row, else the
 * history's exact count; a filter without variable conditions, or over instance ids, counts as
 * before, and so does every filter where no cap is named.
 */

import { DefinitionId, InstanceId, type InstanceFilter } from "@miragon/pulse-engine-core"
import { describe, expect, it } from "vitest"
import { type FakeCall, fakePort, type Route } from "../testing/fake-port.js"
import { InstanceSearch, VARIABLE_COUNT_MOST } from "./instance-search.js"

const VERSION = DefinitionId("order:1:a")

const BY_VARIABLE: InstanceFilter = {
  definitionId: VERSION,
  lifecycle: "running",
  variables: [{ name: "orderId", operator: "equals", valueJson: "1001" }],
}

const HISTORY_BODY = {
  processDefinitionId: "order:1:a",
  unfinished: true,
  variables: [{ name: "orderId", operator: "eq", value: 1001 }],
}

/** The history over `found` instances, its rows as many as a window asks for past its offset. */
function history(found: number): Readonly<Record<string, Route>> {
  return {
    queryHistoricProcessInstances: (input) => {
      const firstResult = Number(input.query.firstResult)
      const maxResults = Number(input.query.maxResults)
      const rows = Math.max(0, Math.min(maxResults, found - firstResult))
      return Array.from({ length: rows }, (_, at) => ({
        id: `p${String(firstResult + at)}`,
        processDefinitionId: "order:1:a",
        processDefinitionKey: "order",
        processDefinitionVersion: 1,
        state: "ACTIVE",
      }))
    },
    queryHistoricProcessInstancesCount: () => ({ count: found }),
    getProcessInstancesCount: () => ({ count: 0 }),
  }
}

function searchOver(found: number, most?: number) {
  const port = fakePort(history(found))
  return { port, search: new InstanceSearch(port, undefined, most) }
}

const sent = (calls: readonly FakeCall[]) => calls.map((call) => call.operationId)

describe("InstanceSearch.count by variable conditions, capped", () => {
  it("is the cap as a lower bound past it, one row read past the cap and no count sent", async () => {
    const { port, search } = searchOver(12_000, 5_000)

    expect(await search.count(BY_VARIABLE)).toStrictEqual({ count: 5_000, atLeast: true })
    expect(port.calls).toStrictEqual([
      {
        operationId: "queryHistoricProcessInstances",
        input: {
          pathArgs: [],
          query: { firstResult: "5000", maxResults: "1" },
          body: { ...HISTORY_BODY, sorting: [{ sortBy: "instanceId", sortOrder: "asc" }] },
        },
      },
    ])
  })

  it("is the history's exact count up to the cap, after the row past it was not found", async () => {
    for (const found of [0, 4_999, 5_000]) {
      const { port, search } = searchOver(found, 5_000)

      expect(await search.count(BY_VARIABLE)).toStrictEqual({ count: found })
      expect(sent(port.calls)).toStrictEqual([
        "queryHistoricProcessInstances",
        "queryHistoricProcessInstancesCount",
      ])
      expect(port.calls[1]?.input.body).toStrictEqual(HISTORY_BODY)
    }
  })

  it("keeps a lower bound for the instances without an incident past the cap", async () => {
    const { search } = searchOver(12_000, 5_000)

    expect(await search.count({ ...BY_VARIABLE, withIncident: false })).toStrictEqual({
      count: 5_000,
      atLeast: true,
    })
  })

  it("counts exactly where no cap is named, without variable conditions, or over instance ids", async () => {
    const uncapped = searchOver(12_000)
    expect(await uncapped.search.count(BY_VARIABLE)).toStrictEqual({ count: 12_000 })
    expect(sent(uncapped.port.calls)).toStrictEqual(["queryHistoricProcessInstancesCount"])

    const plain = searchOver(12_000, 5_000)
    expect(await plain.search.count({ definitionId: VERSION })).toStrictEqual({ count: 12_000 })
    expect(sent(plain.port.calls)).toStrictEqual(["queryHistoricProcessInstancesCount"])

    const byIds = searchOver(1, 5_000)
    const ids = { ...BY_VARIABLE, instanceIds: [InstanceId("p0")] }
    expect(await byIds.search.count(ids)).toStrictEqual({ count: 1 })
    expect(sent(byIds.port.calls)).toStrictEqual(["queryHistoricProcessInstancesCount"])
  })

  it("caps at as many instances as the runtime's listing with an incident holds", () => {
    expect(VARIABLE_COUNT_MOST).toBe(5_000)
  })
})
