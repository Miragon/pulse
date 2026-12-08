import { BpmnProcessId, IncidentCauses } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { CauseLists, CauseScope, type CauseListData } from "../../src/index.js"
import { Causes } from "./support/causes.js"

const causesOf = (data: CauseListData) =>
  (data.groups ?? []).map(({ bpmnProcessId, tenantId, elementId, type, count }) =>
    [bpmnProcessId, tenantId ?? "", elementId, type, count].join(" "),
  )

describe("a cause list's grouping", () => {
  test("joins the incidents of one process, tenant, element, type and masked message", () => {
    const data = Causes.data({
      definitions: [Causes.summary("order", 7), Causes.summary("order", 1, { tenantId: "north" })],
      items: [
        Causes.incident(1, { message: "Card declined for order 17", minutesAgo: 10 }),
        Causes.incident(2, { message: "card  declined for order 18" }),
        Causes.incident(3, { elementId: "reserve" }),
        Causes.incident(4, { type: "failedExternalTask" }),
        Causes.incident(5, { message: "Printer offline" }),
        Causes.incident(6, { tenantId: "north" }),
        Causes.incident(7, { minutesAgo: 400 }),
      ],
    })

    expect(causesOf(data)).toEqual([
      "order  charge failedJob 3",
      "order  charge failedExternalTask 1",
      "order  charge failedJob 1",
      "order  reserve failedJob 1",
      "order north charge failedJob 1",
    ])
    expect(data.groups?.[0]).toMatchObject({
      signature: "card declined for order <n>",
      key: IncidentCauses.of(Causes.incident(1)).key,
      message: "Card declined for order 17",
      newest: {
        incidentId: "inc-0001",
        instanceId: "pi-0001",
        definitionId: "order:3",
        version: 3,
        createdAt: Causes.at(10),
      },
    })
  })

  test("never joins two dialects' words for one failure, since the type is the engine's own", () => {
    const data = Causes.data({
      definitions: [Causes.summary("order", 2)],
      items: [Causes.incident(1), Causes.incident(2, { type: "JOB_NO_RETRIES" })],
    })

    expect(data.groups?.map(({ type }) => type)).toEqual(["failedJob", "JOB_NO_RETRIES"])
  })

  test("names every type read for the filter, each once in text order, whatever the message", () => {
    const data = Causes.data(
      {
        definitions: [Causes.summary("order", 4)],
        items: [
          Causes.incident(1, { type: "UNHANDLED_ERROR_EVENT", message: "Other" }),
          Causes.incident(2, { type: "failedJob" }),
          Causes.incident(3, { type: "JOB_NO_RETRIES", message: "Other" }),
          Causes.incident(4, { type: "failedJob" }),
        ],
      },
      Causes.request({ filter: { signature: "other" } }),
    )

    expect(data.types).toEqual(["failedJob", "JOB_NO_RETRIES", "UNHANDLED_ERROR_EVENT"])
    expect(data.groups).toHaveLength(2)
  })

  test("keeps the newest message to 300 characters, which a surface reads as maybe cut, and its root cause where it differs", () => {
    const long = `x`.repeat(310)
    const data = Causes.data({
      definitions: [Causes.summary("order", 3)],
      items: [
        Causes.incident(1, { elementId: "a", message: long }),
        Causes.incident(2, {
          elementId: "b",
          message: "org.acme.PaymentException: card  declined",
        }),
        Causes.incident(3, { elementId: "c", message: "Card  declined " }),
        Causes.incident(4, { elementId: "d", message: "" }),
      ],
    })

    expect(data.groups?.map(({ message, rootCause }) => [message.length, rootCause])).toEqual([
      [300, `${"x".repeat(299)}…`],
      [41, "PaymentException: card declined"],
      [15, undefined],
      [0, undefined],
    ])
    expect(data.groups?.[2]).not.toHaveProperty("rootCause")
    expect(data.groups?.[3]).not.toHaveProperty("rootCause")
    expect(data.groups?.map((group) => CauseLists.mayBeCut(group))).toEqual([
      true,
      false,
      false,
      false,
    ])
    expect(CauseLists.mayBeCut({ message: "x".repeat(299) })).toBe(false)
  })
})

describe("a cause list's order, what fails now first", () => {
  test("puts processes by their last hour, then their count, then the engine screen's order", () => {
    const data = Causes.data({
      definitions: [
        Causes.summary("backlog", 500),
        Causes.summary("fresh", 2),
        Causes.summary("freshest", 2, { withIncident: 9 }),
        Causes.summary("busy", 9, { running: 40 }),
        Causes.summary("idle", 9, { running: 20, name: "A process" }),
        Causes.summary("named", 9, { running: 20, name: "B process" }),
      ],
      items: [
        Causes.incident(1, { process: "fresh", minutesAgo: 3 }),
        Causes.incident(2, { process: "freshest", minutesAgo: 3 }),
        Causes.incident(3, { process: "ghost", minutesAgo: 400 }),
      ],
    })

    expect(data.processes?.map(({ bpmnProcessId }) => bpmnProcessId)).toEqual([
      "freshest",
      "fresh",
      "backlog",
      "busy",
      "idle",
      "named",
      "ghost",
    ])
  })

  test("puts causes by their last hour, then their count, then their newest, then their key", () => {
    const data = Causes.data({
      definitions: [Causes.summary("order", 20)],
      items: [
        ...Causes.many(1, 5, { elementId: "big", minutesAgo: 300 }),
        Causes.incident(6, { elementId: "now", minutesAgo: 2 }),
        ...Causes.many(7, 2, { elementId: "older", minutesAgo: 200 }),
        ...Causes.many(9, 2, { elementId: "newer", minutesAgo: 100 }),
        ...Causes.many(11, 2, { elementId: "b-same", minutesAgo: 100 }),
        ...Causes.many(13, 2, { elementId: "a-same", minutesAgo: 100 }),
      ],
    })

    expect(data.groups?.map(({ elementId }) => elementId)).toEqual([
      "now",
      "big",
      "a-same",
      "b-same",
      "newer",
      "older",
    ])
  })
})

describe("a cause list's causes per process", () => {
  const items = Array.from({ length: 13 }, (_, n) =>
    Causes.incident(n + 1, { elementId: `task-${String(n).padStart(2, "0")}` }),
  )
  const definitions = [Causes.summary("order", 13), Causes.summary("label", 1)]
  const world = { definitions, items: [...items, Causes.incident(99, { process: "label" })] }

  test("are 10 at most across processes, the rest counted", () => {
    const data = Causes.data(world)

    expect(data.groups).toHaveLength(11)
    expect(data.processes?.map(({ moreCauses }) => moreCauses)).toEqual([3, 0])
  })

  test("are every one up to 500 where the view names a process", () => {
    const data = Causes.data(
      world,
      Causes.request({ filter: { bpmnProcessId: BpmnProcessId("order") } }),
    )

    expect(data.groups).toHaveLength(13)
    expect(data.processes?.map(({ moreCauses }) => moreCauses)).toEqual([0])
  })

  test("are 500 in the whole answer where the view names a process, its tenants in their order", () => {
    const causes = (from: number, count: number, tenantId?: string) =>
      Array.from({ length: count }, (_, n) =>
        Causes.incident(from + n, {
          elementId: `task-${String(from + n)}`,
          ...(tenantId === undefined ? {} : { tenantId }),
        }),
      )
    const data = Causes.data(
      {
        definitions: [
          Causes.summary("order", 300),
          Causes.summary("order", 320, { tenantId: "north" }),
        ],
        items: [...causes(1, 300), ...causes(1_001, 320, "north")],
      },
      Causes.request({ filter: { bpmnProcessId: BpmnProcessId("order") } }),
    )

    expect(data.groups).toHaveLength(500)
    expect(data.processes?.map(({ tenantId, moreCauses }) => [tenantId, moreCauses])).toEqual([
      ["north", 0],
      [undefined, 120],
    ])
  })
})

describe("a cause list's search", () => {
  const world = {
    definitions: [
      Causes.summary("order", 2, { name: "Order Fulfilment" }),
      Causes.summary("label", 1, { tenantId: "North" }),
    ],
    items: [
      Causes.incident(1, { elementId: "ChargeCard" }),
      Causes.incident(2, { elementId: "reserve", message: "Out of STOCK" }),
      Causes.incident(3, {
        process: "label",
        tenantId: "North",
        elementId: "print",
        message: "Printer offline",
      }),
    ],
  }
  const head = (bpmnProcessId: string, name: string, incidents: number) => ({
    bpmnProcessId,
    name,
    running: incidents + 10,
    withIncident: incidents,
    incidents,
    lastHourAtLeast: true,
    moreCauses: 0,
  })
  const found = (search: string) => {
    const data = Causes.data(world, Causes.request({ filter: { search } }))
    return { causes: data.groups?.map(({ elementId }) => elementId), totals: data.totals }
  }

  test("narrows the causes by element, message, process, its name or its tenant, in any case", () => {
    expect(found(" chargecard ").causes).toEqual(["ChargeCard"])
    expect(found("stock").causes).toEqual(["reserve"])
    expect(found("ORDER").causes).toEqual(["ChargeCard", "reserve"])
    expect(found("fulfil").causes).toEqual(["ChargeCard", "reserve"])
    expect(found("north").causes).toEqual(["print"])
    expect(found("nowhere").causes).toEqual([])
    expect(found("here").causes).toEqual([])
  })

  test("keeps the head of a process it names whose incidents a stopped read did not reach, with no group", () => {
    const data = Causes.data(
      {
        definitions: [
          Causes.summary("order", 5, { name: "Order" }),
          Causes.summary("audit", 3, { name: "Audit" }),
        ],
        items: Causes.many(1, 5, { minutesAgo: 10 }),
        truncated: true,
      },
      Causes.request({ filter: { search: " AUDIT " }, limit: 5 }),
    )

    expect(data).toStrictEqual({
      engine: "prod-a",
      asOf: "2026-12-08T10:00:00.000Z",
      filter: { search: " AUDIT " },
      read: { limit: 5, incidents: 5, complete: false, olderBefore: "2026-12-08T09:50:00.001Z" },
      totals: { processes: 2, incidents: 8, lastHour: 5, lastHourAtLeast: true },
      processes: [
        { ...head("order", "Order", 5), read: 5, lastHour: 5 },
        { ...head("audit", "Audit", 3), read: 0, lastHour: 0 },
      ],
      groups: [],
      types: ["failedJob"],
    })
    expect(data.processes?.filter((one) => CauseScope.findsProcess("audit", one))).toHaveLength(1)
  })

  test("never narrows the heads or a count", () => {
    const data = Causes.data(world, Causes.request({ filter: { search: "stock" } }))

    expect(found("nowhere").totals).toStrictEqual(found("").totals)
    expect(
      data.processes?.map(({ bpmnProcessId, incidents }) => [bpmnProcessId, incidents]),
    ).toEqual([
      ["order", 2],
      ["label", 1],
    ])
  })
})
