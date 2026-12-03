import { BpmnProcessId, IsoTimestamp } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { DateWindows } from "../../src/mapping/date-windows.js"
import { DefinitionRefsCache } from "../../src/reading/definition-refs-cache.js"
import { IncidentSearch } from "../../src/reading/incident-search.js"
import { InstanceSearch } from "../../src/reading/instance-search.js"
import { clientWith, page, type RestRoute } from "../support/fake-transport.js"

const ORDER = BpmnProcessId("order")
const FROM = IsoTimestamp("2026-12-01T00:00:00Z")
const UNTIL = IsoTimestamp("2026-12-02T00:00:00Z")
const INSTANCES = "POST /process-instances/search"
const CAPPED = page([], { totalItems: 10000, hasMoreTotalItems: true })

function instancesWith(routes: readonly RestRoute[]) {
  const { camunda, client } = clientWith(routes)
  return { camunda, instances: new InstanceSearch(client, new DefinitionRefsCache(client)) }
}

describe("a time window", () => {
  test("reads as the cluster's date range, its after bound $gte and its before bound $lt", () => {
    expect(DateWindows.of(FROM, UNTIL)).toStrictEqual({
      $gte: "2026-12-01T00:00:00.000Z",
      $lt: "2026-12-02T00:00:00.000Z",
    })
    expect(DateWindows.of(FROM, undefined)).toStrictEqual({ $gte: "2026-12-01T00:00:00.000Z" })
    expect(DateWindows.of(undefined, UNTIL)).toStrictEqual({ $lt: "2026-12-02T00:00:00.000Z" })
    expect(DateWindows.of(undefined, undefined)).toBeUndefined()
  })

  test("sends each bound as an instant in UTC", () => {
    expect(DateWindows.of("2026-12-01T10:00:00+01:00" as IsoTimestamp, undefined)).toStrictEqual({
      $gte: "2026-12-01T09:00:00.000Z",
    })
  })

  test.each(["startedAfter", "startedBefore", "endedAfter", "endedBefore"] as const)(
    "is in a filter by %s alone",
    (bound) => {
      expect(DateWindows.inFilter({ [bound]: FROM })).toBe(true)
    },
  )

  test("is in no filter without a bound", () => {
    expect(DateWindows.inFilter({ bpmnProcessId: ORDER, lifecycle: "running" })).toBe(false)
  })
})

describe("the instance search over a time window", () => {
  test("asks for the starts and the ends in their ranges, an end range in place of the lifecycle", async () => {
    const { camunda, instances } = instancesWith([{ route: INSTANCES, answer: page([]) }])

    await instances.search(
      { bpmnProcessId: ORDER, lifecycle: "ended", startedAfter: FROM, endedBefore: UNTIL },
      { limit: 2 },
    )

    expect(JSON.stringify(camunda.bodiesOf(INSTANCES)[0])).toContain(
      '"filter":{"processDefinitionId":"order","startDate":{"$gte":"2026-12-01T00:00:00.000Z"},"endDate":{"$lt":"2026-12-02T00:00:00.000Z"}}',
    )
  })

  test("keeps the lifecycle's end where only the start is bounded", async () => {
    const { camunda, instances } = instancesWith([{ route: INSTANCES, answer: page([]) }])

    await instances.search({ lifecycle: "running", startedBefore: UNTIL }, { limit: 2 })

    expect(camunda.bodiesOf(INSTANCES)[0]).toMatchObject({
      filter: { startDate: { $lt: "2026-12-02T00:00:00.000Z" }, endDate: { $exists: false } },
    })
  })

  test("finds and counts no running instance in an end window, without a request", async () => {
    const { camunda, instances } = instancesWith([])
    const filter = { lifecycle: "running", endedAfter: FROM } as const

    expect(await instances.search(filter, { limit: 2 })).toStrictEqual({ items: [] })
    expect(await instances.count(filter)).toStrictEqual({ count: 0 })
    expect(camunda.requests).toStrictEqual([])
  })

  test("counts the running instances of a start window past the cap as a lower bound, never from the statistics", async () => {
    const { camunda, instances } = instancesWith([{ route: INSTANCES, answer: CAPPED }])

    expect(
      await instances.count({ bpmnProcessId: ORDER, lifecycle: "running", startedAfter: FROM }),
    ).toStrictEqual({ count: 10000, atLeast: true })
    expect(camunda.requests.map(({ route }) => route)).toStrictEqual([INSTANCES])
  })
})

describe("the incident search over a time window", () => {
  test("asks for the open incidents created in its range", async () => {
    const { camunda, client } = clientWith([{ route: "POST /incidents/search", answer: page([]) }])
    const incidents = new IncidentSearch(client, new DefinitionRefsCache(client))

    await incidents.search(
      { bpmnProcessId: ORDER, createdAfter: FROM, createdBefore: UNTIL },
      {
        limit: 50,
      },
    )

    expect(camunda.bodiesOf("POST /incidents/search")[0]).toMatchObject({
      filter: {
        processDefinitionId: "order",
        creationTime: { $gte: "2026-12-01T00:00:00.000Z", $lt: "2026-12-02T00:00:00.000Z" },
        state: "ACTIVE",
      },
    })
  })
})
