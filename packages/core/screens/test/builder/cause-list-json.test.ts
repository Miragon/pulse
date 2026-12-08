import { BpmnProcessId, ElementId, IsoTimestamp, TenantId } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { CauseList, ScreenJson, type CauseFilter } from "../../src/builder/index.js"
import { Causes } from "./support/causes.js"

const CAUSE: CauseFilter = {
  bpmnProcessId: BpmnProcessId("order"),
  tenantId: TenantId("north"),
  elementId: ElementId("charge"),
  type: "failedJob",
  signature: "card declined for order <n>",
}

describe("the cause list's JSON form", () => {
  test("holds a cause's list and first page as data, each lower bound named", () => {
    const facts = Causes.facts(
      {
        definitions: [Causes.summary("order", 7, { tenantId: "north", name: "Order" })],
        items: [
          Causes.incident(1, { tenantId: "north", minutesAgo: 10 }),
          Causes.incident(2, { tenantId: "north", message: "Card declined for order 18" }),
          Causes.incident(3, { tenantId: "north", message: "Printer offline", minutesAgo: 200 }),
        ],
        truncated: true,
      },
      Causes.request({ filter: CAUSE, unread: ["outsideAnyProcess"] }),
    )

    const data = ScreenJson.causeList(
      CauseList.of({ ...facts, atElement: { count: 2_431, atLeast: true } }),
    )

    expect(data).toStrictEqual({
      engine: "prod-a",
      asOf: "2026-12-08T10:00:00.000Z",
      filter: {
        bpmnProcessId: "order",
        tenantId: "north",
        elementId: "charge",
        type: "failedJob",
        signature: "card declined for order <n>",
      },
      read: { limit: 2_000, incidents: 3, complete: false, olderBefore: Causes.through(200) },
      totals: { processes: 1, incidents: 2, incidentsAtLeast: true, lastHour: 1 },
      processes: [
        {
          bpmnProcessId: "order",
          tenantId: "north",
          name: "Order",
          running: 17,
          withIncident: 7,
          incidents: 2,
          incidentsAtLeast: true,
          read: 2,
          lastHour: 1,
          moreCauses: 0,
        },
      ],
      groups: [
        {
          bpmnProcessId: "order",
          tenantId: "north",
          elementId: "charge",
          type: "failedJob",
          signature: "card declined for order <n>",
          key: "charge::failedJob::card declined for order <n>",
          message: "Card declined for order 17",
          count: 2,
          countAtLeast: true,
          lastHour: 1,
          newest: {
            incidentId: "inc-0001",
            instanceId: "pi-0001",
            definitionId: "order:3",
            version: 3,
            createdAt: Causes.at(10),
          },
        },
      ],
      types: ["failedJob"],
      cause: {
        atElement: { count: 2_431, atLeast: true },
        rows: [1, 2].map((n) => ({
          id: `inc-000${n}`,
          instanceId: `pi-000${n}`,
          definition: { id: "order:3", bpmnProcessId: "order", tenantId: "north", version: 3 },
          elementId: "charge",
          type: "failedJob",
          message: `Card declined for order ${16 + n}`,
          createdAt: Causes.at(n === 1 ? 10 : 120),
        })),
        next: `${Causes.at(200)}|`,
      },
      unread: ["outsideAnyProcess"],
    })
    expect(JSON.parse(JSON.stringify(data))).toStrictEqual(data)
  })

  test("leaves out what no lower bound, no tenant and no unread part asks for", () => {
    const data = Causes.data({
      definitions: [Causes.summary("order", 1)],
      items: [Causes.incident(1)],
    })

    expect(data).toStrictEqual({
      engine: "prod-a",
      asOf: "2026-12-08T10:00:00.000Z",
      filter: {},
      read: { limit: 2_000, incidents: 1, complete: true, olderBefore: null },
      totals: { processes: 1, incidents: 1, lastHour: 0 },
      processes: [
        {
          bpmnProcessId: "order",
          running: 11,
          withIncident: 1,
          incidents: 1,
          read: 1,
          lastHour: 0,
          moreCauses: 0,
        },
      ],
      groups: [expect.not.objectContaining({ countAtLeast: true }) as unknown],
      types: ["failedJob"],
    })
    expect(data.groups?.[0]).not.toHaveProperty("tenantId")
    expect(data.groups?.[0]).not.toHaveProperty("lastHourAtLeast")
  })

  test("names the filter as asked: none of a tenant as null, a time and a search as given", () => {
    const before = IsoTimestamp("2026-12-08T09:00:00.000Z")
    const filter = { bpmnProcessId: BpmnProcessId("order"), tenantId: null, before, search: "card" }

    expect(Causes.data({}, Causes.request({ filter })).filter).toStrictEqual({
      bpmnProcessId: "order",
      tenantId: null,
      before: "2026-12-08T09:00:00.000Z",
      search: "card",
    })
  })

  test("keeps an exact count at the element without a bound, and a failed one as null", () => {
    const facts = Causes.facts({}, Causes.request({ filter: CAUSE }))
    const atElement = (count: { count: number } | null) =>
      ScreenJson.causeList(CauseList.of({ ...facts, atElement: count })).cause?.atElement

    expect(atElement({ count: 12 })).toStrictEqual({ count: 12 })
    expect(atElement(null)).toBeNull()
  })
})
