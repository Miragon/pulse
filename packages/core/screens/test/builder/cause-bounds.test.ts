import { BpmnProcessId, ElementId, IsoTimestamp, TenantId } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import type { CauseProcessData } from "../../src/index.js"
import { Causes } from "./support/causes.js"

const ORDER = BpmnProcessId("order")

const headsOf = (processes: readonly CauseProcessData[] | null) =>
  (processes ?? []).map(({ bpmnProcessId, tenantId, incidents, incidentsAtLeast, read }) => ({
    process: tenantId === undefined ? bpmnProcessId : `${bpmnProcessId}/${tenantId}`,
    incidents,
    read,
    ...(incidentsAtLeast === undefined ? {} : { atLeast: incidentsAtLeast }),
  }))

describe("a cause list's groups", () => {
  test("are exact where the read ended before its limit, and so are the heads", () => {
    const data = Causes.data({
      definitions: [
        Causes.summary("order", 3),
        Causes.summary("label", 1),
        Causes.summary("audit", 0),
      ],
      items: [
        ...Causes.many(1, 2),
        Causes.incident(3, { elementId: "reserve", message: "Out of stock" }),
        Causes.incident(4, { process: "label", elementId: "print" }),
      ],
    })

    expect(data.read).toStrictEqual({
      limit: 2_000,
      incidents: 4,
      complete: true,
      olderBefore: null,
    })
    expect(headsOf(data.processes)).toStrictEqual([
      { process: "order", incidents: 3, read: 3 },
      { process: "label", incidents: 1, read: 1 },
    ])
    expect(
      data.groups?.map(({ elementId, count, countAtLeast }) => [elementId, count, countAtLeast]),
    ).toEqual([
      ["charge", 2, undefined],
      ["reserve", 1, undefined],
      ["print", 1, undefined],
    ])
    expect(data.totals).toStrictEqual({ processes: 2, incidents: 4, lastHour: 0 })
  })

  test("are at least the incidents read where the read stopped, while the heads stay the statistics' counts", () => {
    const data = Causes.data({
      definitions: [Causes.summary("order", 900)],
      items: Causes.many(1, 5),
      truncated: true,
    })

    expect(data.read.complete).toBe(false)
    expect(headsOf(data.processes)).toStrictEqual([{ process: "order", incidents: 900, read: 5 }])
    expect(data.groups?.map(({ count, countAtLeast }) => [count, countAtLeast])).toEqual([
      [5, true],
    ])
    expect(data.totals).toMatchObject({ incidents: 900 })
    expect(data.totals).not.toHaveProperty("incidentsAtLeast")
  })

  test("drop a repeated incident by its id, so a run read twice counts once", () => {
    const [first, second] = Causes.many(1, 2)
    const data = Causes.data({
      definitions: [Causes.summary("order", 2)],
      items: [first, second, first].filter((incident) => incident !== undefined),
    })

    expect(data.read.incidents).toBe(2)
    expect(data.groups?.[0]?.count).toBe(2)
  })
})

describe("a cause list's heads beside its read", () => {
  test("count each at least its incidents read, by key and tenant, as a cluster's processes do", () => {
    const listed = [
      Causes.summary("order", 0),
      Causes.summary("order", 0, { tenantId: "tenant-a" }),
    ]

    const data = Causes.data({
      definitions: listed,
      items: [Causes.incident(1), Causes.incident(2, { tenantId: "tenant-a" })],
    })

    expect(headsOf(data.processes)).toStrictEqual([
      { process: "order", incidents: 1, read: 1, atLeast: true },
      { process: "order/tenant-a", incidents: 1, read: 1, atLeast: true },
    ])
    expect(data.totals).toMatchObject({ incidents: 2, incidentsAtLeast: true })
  })

  test("keep a head the engine stopped counting at as a lower bound, though the read holds fewer", () => {
    const data = Causes.data({
      definitions: [Causes.summary("order", 10_000, { atLeast: true })],
      items: Causes.many(1, 3),
      truncated: true,
    })

    expect(headsOf(data.processes)).toStrictEqual([
      { process: "order", incidents: 10_000, read: 3, atLeast: true },
    ])
  })

  test("name the incidents of a process the list lacks as a head of its own, at least those read", () => {
    const data = Causes.data({
      definitions: [Causes.summary("order", 1)],
      items: [
        Causes.incident(1),
        Causes.incident(2, { tenantId: "tenant-b", name: "Order fulfilment" }),
        Causes.incident(3, { tenantId: "tenant-b", name: "Order", minutesAgo: 200 }),
      ],
    })

    expect(headsOf(data.processes)).toStrictEqual([
      { process: "order/tenant-b", incidents: 2, read: 2, atLeast: true },
      { process: "order", incidents: 1, read: 1 },
    ])
    expect(data.processes?.[0]).toMatchObject({ unlisted: true, name: "Order fulfilment" })
    expect(data.processes?.[0]).not.toHaveProperty("running")
    expect(data.processes?.[1]).not.toHaveProperty("unlisted")
    expect(data.processes?.[1]).toMatchObject({ running: 11, withIncident: 1 })
  })

  test("count a process's tenants by the statistics where the view names the process", () => {
    const definitions = [
      Causes.summary("order", 5),
      Causes.summary("order", 7, { tenantId: "north" }),
      Causes.summary("label", 2),
    ]
    const view = (tenantId?: TenantId | null) =>
      headsOf(
        Causes.data(
          { definitions },
          Causes.request({
            filter:
              tenantId === undefined
                ? { bpmnProcessId: ORDER }
                : { bpmnProcessId: ORDER, tenantId },
          }),
        ).processes,
      ).map(({ process, incidents }) => [process, incidents])

    expect(view()).toEqual([
      ["order/north", 7],
      ["order", 5],
    ])
    expect(view(TenantId("north"))).toEqual([["order/north", 7]])
    expect(view(null)).toEqual([["order", 5]])
    expect(
      headsOf(
        Causes.data({ definitions }, Causes.request({ filter: { tenantId: null } })).processes,
      ),
    ).toHaveLength(2)
  })

  test("count from the read where the view narrows past process and tenant: exact where complete, else at least", () => {
    const definitions = [Causes.summary("order", 50, { name: "Order" }), Causes.summary("label", 9)]
    const items = [
      Causes.incident(1, { name: "Order, old name", version: 1 }),
      Causes.incident(2),
      Causes.incident(3, { process: "audit" }),
    ]
    const narrowed = (truncated: boolean) =>
      Causes.data(
        { definitions, items, truncated },
        Causes.request({ filter: { elementId: ElementId("charge") } }),
      )

    expect(headsOf(narrowed(false).processes)).toStrictEqual([
      { process: "order", incidents: 2, read: 2 },
      { process: "audit", incidents: 1, read: 1 },
    ])
    expect(headsOf(narrowed(true).processes)).toStrictEqual([
      { process: "order", incidents: 2, read: 2, atLeast: true },
      { process: "audit", incidents: 1, read: 1, atLeast: true },
    ])
    expect(narrowed(false).processes?.map(({ name, unlisted }) => [name, unlisted])).toEqual([
      ["Order", undefined],
      [undefined, true],
    ])
  })

  test("count from the read where the view names a type, a message or a time alone", () => {
    const definitions = [Causes.summary("order", 50)]
    const items = [Causes.incident(1), Causes.incident(2, { message: "Out of stock" })]
    const filters = [
      { type: "failedJob" },
      { signature: "out of stock" },
      { before: IsoTimestamp("2026-12-08T09:00:00.000Z") },
    ]

    expect(
      filters.map(
        (filter) =>
          Causes.data({ definitions, items }, Causes.request({ filter })).totals?.incidents,
      ),
    ).toEqual([2, 1, 2])
  })
})

describe("a cause list's last hour", () => {
  const lastHourOf = (minutesAgo: readonly number[], truncated: boolean) => {
    const items = minutesAgo.map((ago, n) => Causes.incident(n + 1, { minutesAgo: ago }))
    const data = Causes.data({ definitions: [Causes.summary("order", 99)], items, truncated })
    return [
      data.totals?.lastHour,
      data.totals?.lastHourAtLeast,
      data.processes?.[0]?.lastHourAtLeast,
      data.groups?.[0]?.lastHourAtLeast,
    ]
  }

  test("is exact where the read was complete or reaches past the hour", () => {
    expect(lastHourOf([1, 60, 90], false)).toEqual([2, undefined, undefined, undefined])
    expect(lastHourOf([1, 60, 61], true)).toEqual([2, undefined, undefined, undefined])
  })

  test("is at least what was read where the read stopped within the hour", () => {
    expect(lastHourOf([1, 59], true)).toEqual([2, true, true, true])
    expect(lastHourOf([1, 60], true)).toEqual([2, true, true, true])
  })

  test("is at least 0 where the read stopped and held nothing", () => {
    const data = Causes.data({ definitions: [Causes.summary("order", 4)], truncated: true })

    expect(data.read).toStrictEqual({
      limit: 2_000,
      incidents: 0,
      complete: false,
      olderBefore: null,
    })
    expect(data.totals).toStrictEqual({
      processes: 1,
      incidents: 4,
      lastHour: 0,
      lastHourAtLeast: true,
    })
  })

  test("counts each group's and each head's incidents of the hour apart", () => {
    const data = Causes.data({
      definitions: [Causes.summary("order", 3), Causes.summary("label", 1)],
      items: [
        Causes.incident(1, { minutesAgo: 5 }),
        Causes.incident(2, { minutesAgo: 70 }),
        Causes.incident(3, { minutesAgo: 10, elementId: "reserve" }),
        Causes.incident(4, { minutesAgo: 30, process: "label" }),
      ],
    })

    expect(data.processes?.map(({ lastHour }) => lastHour)).toEqual([2, 1])
    expect(data.groups?.map(({ elementId, lastHour }) => [elementId, lastHour])).toEqual([
      ["charge", 1],
      ["reserve", 1],
      ["charge", 1],
    ])
  })
})

describe("a cause list's read", () => {
  test("names where older incidents start where it stopped: past its oldest's millisecond, never skipping one raised then", () => {
    const data = Causes.data({
      definitions: [Causes.summary("order", 9)],
      items: [Causes.incident(1, { minutesAgo: 10 }), Causes.incident(2, { minutesAgo: 30 })],
      truncated: true,
    })

    expect(data.read).toStrictEqual({
      limit: 2_000,
      incidents: 2,
      complete: false,
      olderBefore: "2026-12-08T09:30:00.001Z",
    })
  })

  test("leaves a narrowed view's totals at least what it read where it stopped, though it read none", () => {
    const narrowed = (truncated: boolean) =>
      Causes.data(
        { definitions: [Causes.summary("order", 9)], truncated },
        Causes.request({ filter: { elementId: ElementId("charge") } }),
      ).totals

    expect(narrowed(true)).toStrictEqual({
      processes: 0,
      incidents: 0,
      incidentsAtLeast: true,
      lastHour: 0,
      lastHourAtLeast: true,
    })
    expect(narrowed(false)).toStrictEqual({ processes: 0, incidents: 0, lastHour: 0 })
  })
})
