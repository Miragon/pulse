import { BpmnProcessId, ElementId } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { CauseList, ScreenJson } from "../../src/builder/index.js"
import { CauseLists, type CauseListData } from "../../src/index.js"
import { Causes, type CauseWorld } from "../builder/support/causes.js"

const list = (engine: string, world: CauseWorld, filter = {}): CauseListData =>
  Causes.data(world, Causes.request({ filter }), engine)

const PROD_A = list("prod-a", {
  definitions: [Causes.summary("order", 3), Causes.summary("label", 1)],
  items: [...Causes.many(1, 2), Causes.incident(3, { process: "label", minutesAgo: 30 })],
})
const PROD_B = list("prod-b", {
  definitions: [Causes.summary("order", 900), Causes.summary("order", 2, { tenantId: "north" })],
  items: [...Causes.many(11, 5, { minutesAgo: 90 }), Causes.incident(16, { tenantId: "north" })],
  truncated: true,
})
const CLUSTER = list("c8-eu", {
  definitions: [Causes.summary("order", 10_000, { atLeast: true })],
  items: [Causes.incident(21, { type: "JOB_NO_RETRIES", minutesAgo: 20 })],
})

const headsOf = (data: ReturnType<typeof CauseLists.merged>) =>
  data.processes.map(({ bpmnProcessId, tenantId, incidents, incidentsAtLeast, read, engines }) => ({
    process: tenantId === undefined ? bpmnProcessId : `${bpmnProcessId}/${tenantId}`,
    incidents,
    read,
    engines,
    ...(incidentsAtLeast === undefined ? {} : { atLeast: true }),
  }))

describe("the cause lists of several engines, merged", () => {
  test("join the heads by key and tenant and sum them, a lower bound where one part is", () => {
    const exact = CauseLists.merged([PROD_A, PROD_B])
    const bounded = CauseLists.merged([PROD_A, CLUSTER])

    expect(headsOf(exact)).toStrictEqual([
      { process: "label", incidents: 1, read: 1, engines: ["prod-a"] },
      { process: "order", incidents: 903, read: 7, engines: ["prod-a", "prod-b"] },
      { process: "order/north", incidents: 2, read: 1, engines: ["prod-b"] },
    ])
    expect(exact.totals).toStrictEqual({ engines: 2, processes: 3, incidents: 906, lastHour: 1 })
    expect(headsOf(bounded)[0]).toMatchObject({
      process: "order",
      incidents: 10_003,
      atLeast: true,
    })
    expect(bounded.totals).toMatchObject({ incidents: 10_004, incidentsAtLeast: true, lastHour: 2 })
    expect(bounded.processes[0]).toMatchObject({ running: 10_023, withIncident: 10_003 })
  })

  test("join the causes by process, tenant and key, a lower bound where an engine holding the process stopped", () => {
    const merged = CauseLists.merged([PROD_A, PROD_B, CLUSTER])

    expect(
      merged.groups.map(({ bpmnProcessId, tenantId, type, count, countAtLeast, engines }) => [
        `${bpmnProcessId}${tenantId === undefined ? "" : `/${tenantId}`} ${type} ${count}`,
        countAtLeast ?? false,
        engines.join(" "),
      ]),
    ).toEqual([
      ["order JOB_NO_RETRIES 1", true, "c8-eu"],
      ["order failedJob 7", true, "prod-a prod-b"],
      ["label failedJob 1", false, "prod-a"],
      ["order/north failedJob 1", true, "prod-b"],
    ])
    expect(merged.groups[1]?.newest).toMatchObject({ engine: "prod-b", incidentId: "inc-0011" })
    expect(merged.groups[1]).toMatchObject({ lastHour: 0 })
    expect(merged.groups[1]).not.toHaveProperty("lastHourAtLeast")
  })

  test("take a joined cause's message from the engine that raised it last, the first one's at one instant", () => {
    const at = (engine: string, message: string, minutesAgo: number) =>
      list(engine, {
        definitions: [Causes.summary("order", 1)],
        items: [Causes.incident(1, { message, minutesAgo })],
      })
    const newer = CauseLists.merged([
      at("a", "Card declined for order 1", 50),
      at("b", "Card declined for order 2", 40),
    ])
    const tied = CauseLists.merged([
      at("a", "Card declined for order 1", 40),
      at("b", "Card declined for order 2", 40),
    ])

    expect([newer.groups[0]?.message, newer.groups[0]?.newest.engine]).toEqual([
      "Card declined for order 2",
      "b",
    ])
    expect([tied.groups[0]?.message, tied.groups[0]?.newest.engine]).toEqual([
      "Card declined for order 1",
      "a",
    ])
    expect(newer.groups[0]).not.toHaveProperty("rootCause")
  })

  test("keep a joined cause's root cause and tenant from its newest", () => {
    const message = "org.acme.PaymentException: declined"
    const merged = CauseLists.merged([
      list("a", { definitions: [], items: [Causes.incident(1, { tenantId: "north", message })] }),
    ])

    expect(merged.groups[0]).toMatchObject({
      tenantId: "north",
      rootCause: "PaymentException: declined",
    })
    expect(merged.processes[0]).toMatchObject({ unlisted: true })
    expect(merged.processes[0]).not.toHaveProperty("running")
  })

  test("name a process the list of every engine lacks as unlisted, never one an engine lists", () => {
    const lacking = list("a", { definitions: [], items: [Causes.incident(1)] })

    expect(CauseLists.merged([lacking, PROD_A]).processes[1]).not.toHaveProperty("unlisted")
    expect(CauseLists.merged([lacking, lacking]).processes[0]).toMatchObject({ unlisted: true })
  })

  test("count every engine it read and name each it could not read in its place, never as 0", () => {
    const merged = CauseLists.merged(
      [{ ...PROD_A, unread: ["outsideAnyProcess"] }, CLUSTER],
      ["prod-c"],
    )

    expect(merged.engines).toStrictEqual([
      { engine: "prod-a", asOf: PROD_A.asOf, read: PROD_A.read, unread: ["outsideAnyProcess"] },
      { engine: "c8-eu", asOf: CLUSTER.asOf, read: CLUSTER.read },
      { engine: "prod-c", asOf: null, read: null },
    ])
    expect(merged.totals.engines).toBe(2)
  })

  test("say where every read was complete, and where Show older starts: the latest bound of those that stopped", () => {
    const stopped = (engine: string, minutesAgo: number) =>
      list(engine, { items: [Causes.incident(1, { minutesAgo })], truncated: true })
    const empty = list("d", { truncated: true })

    expect(CauseLists.merged([PROD_A, CLUSTER])).toMatchObject({
      complete: true,
      olderBefore: null,
    })
    expect(CauseLists.merged([empty, stopped("c", 30)]).olderBefore).toBe(Causes.through(30))
    expect(
      CauseLists.merged([PROD_A, stopped("b", 90), stopped("c", 30), empty, stopped("e", 60)]),
    ).toMatchObject({
      complete: false,
      olderBefore: Causes.through(30),
    })
  })

  test("time the merge by its earliest answer and name every type read once", () => {
    const later = { ...CLUSTER, asOf: "2026-12-08T10:00:20.000Z" }
    const earlier = { ...PROD_B, asOf: "2026-12-08T09:59:40.000Z" }

    expect(CauseLists.merged([later, PROD_A, earlier]).asOf).toBe("2026-12-08T09:59:40.000Z")
    expect(CauseLists.merged([CLUSTER, PROD_A, PROD_B]).types).toEqual([
      "failedJob",
      "JOB_NO_RETRIES",
    ])
  })

  test("merge no engine to nothing", () => {
    expect(CauseLists.merged([])).toStrictEqual({
      asOf: null,
      engines: [],
      complete: true,
      olderBefore: null,
      totals: { engines: 0, processes: 0, incidents: 0, lastHour: 0 },
      processes: [],
      groups: [],
      types: [],
    })
  })

  test("refuse a cause's later page, which holds no list", () => {
    const filter = { elementId: ElementId("charge"), type: "failedJob", signature: "x" }
    const page = ScreenJson.causeList(
      CauseList.later({
        engine: "prod-a",
        asOf: Causes.AS_OF,
        request: Causes.request({ filter, after: `${Causes.at(5)}|inc-0001` }),
        scan: Causes.scan([]),
      }),
    )

    expect(() => CauseLists.merged([PROD_A, page])).toThrow(
      new RangeError("The causes of prod-a are a later page, not a list to merge."),
    )
  })
})

describe("the names, tenants and hours of several engines, merged", () => {
  const named = (engine: string, name?: string) =>
    list(engine, {
      definitions: [Causes.summary("order", 1, name === undefined ? {} : { name })],
      items: [Causes.incident(1)],
    })

  test("name a process by the first engine that names it, and leave out a name and a tenant none gives", () => {
    const [nameless] = CauseLists.merged([named("a"), named("b")]).processes

    expect(CauseLists.merged([named("a"), named("b", "Order")]).processes[0]?.name).toBe("Order")
    expect(
      CauseLists.merged([named("a", "Order A"), named("b", "Order B")]).processes[0]?.name,
    ).toBe("Order A")
    expect(nameless).not.toHaveProperty("name")
    expect(nameless).not.toHaveProperty("tenantId")
    expect(CauseLists.merged([named("a")]).groups[0]).not.toHaveProperty("tenantId")
  })

  test("count the last hour at least where one engine's read stopped within it", () => {
    const fresh = list("x", {
      definitions: [Causes.summary("order", 50)],
      items: [Causes.incident(1, { minutesAgo: 5 }), Causes.incident(2, { minutesAgo: 10 })],
      truncated: true,
    })
    const merged = CauseLists.merged([PROD_A, fresh])
    const order = merged.processes.find(({ bpmnProcessId }) => bpmnProcessId === "order")

    expect(order).toMatchObject({ lastHour: 2, lastHourAtLeast: true })
    expect(merged.groups[0]).toMatchObject({
      bpmnProcessId: "order",
      lastHour: 2,
      lastHourAtLeast: true,
    })
    expect(merged.totals).toMatchObject({ lastHour: 3, lastHourAtLeast: true })
    expect(CauseLists.merged([PROD_A]).processes[0]).not.toHaveProperty("lastHourAtLeast")
    expect(CauseLists.merged([PROD_A]).groups[0]).not.toHaveProperty("lastHourAtLeast")
  })
})

describe("the causes per process of several engines, merged", () => {
  const tasks = (engine: string, from: number, count: number, filter = {}) =>
    list(
      engine,
      {
        definitions: [Causes.summary("order", 100)],
        items: Array.from({ length: count }, (_, n) =>
          Causes.incident(from + n, { elementId: `task-${String(from + n).padStart(2, "0")}` }),
        ),
      },
      filter,
    )
  const withLabel = (data: CauseListData): CauseListData => {
    const label = list(data.engine, {
      definitions: [Causes.summary("label", 1)],
      items: [
        Causes.incident(90, { process: "label" }),
        Causes.incident(91, { process: "label", elementId: "b" }),
      ],
    })
    return {
      ...data,
      processes: [...(data.processes ?? []), ...(label.processes ?? [])],
      groups: [...(data.groups ?? []), ...(label.groups ?? [])],
    }
  }
  const shown = (lists: readonly CauseListData[]) => {
    const merged = CauseLists.merged(lists)
    const [process] = merged.processes
    return [merged.groups.length, process?.moreCauses, process?.moreCausesAtLeast ?? false]
  }

  test("are 10 at most, the rest counted exactly where one engine holds the process or none hides one", () => {
    expect(shown([tasks("a", 0, 13)])).toEqual([10, 3, false])
    expect(shown([withLabel(tasks("a", 0, 13))])).toEqual([12, 3, false])
    expect(shown([tasks("a", 0, 6), tasks("b", 6, 6)])).toEqual([10, 2, false])
    expect(shown([tasks("a", 0, 6), tasks("b", 0, 6)])).toEqual([6, 0, false])
  })

  test("count the rest as a lower bound where engines that hold the process each hide some", () => {
    expect(shown([tasks("a", 0, 12), tasks("b", 6, 12)])).toEqual([10, 6, true])
    expect(shown([tasks("a", 0, 12), tasks("b", 20, 3)])).toEqual([10, 3, true])
  })

  test("are every one up to 500 where each engine's view names the process", () => {
    const order = { bpmnProcessId: BpmnProcessId("order") }

    expect(shown([tasks("a", 0, 12, order), tasks("b", 6, 12, order)])).toEqual([18, 0, false])
    expect(shown([tasks("a", 0, 12, order), tasks("b", 6, 12)])).toEqual([10, 6, true])
  })
})
