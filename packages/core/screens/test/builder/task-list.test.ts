import {
  BpmnProcessId,
  DefinitionId,
  ElementId,
  InstanceId,
  PageCursor,
  RuntimeError,
  TenantId,
  type PageRequest,
  type ProcessRuntime,
  type TaskFilter,
} from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { TaskList, type TaskListReads } from "../../src/builder/index.js"
import { ScreenWorld } from "./support/world.js"

const ORDER = BpmnProcessId("pulse-order")
const REVIEW = ElementId("Activity_ReviewOrder")

interface Counted {
  readonly reads: TaskListReads
  readonly searches: (readonly [TaskFilter, PageRequest])[]
  readonly counts: TaskFilter[]
}

function counted(runtime: ProcessRuntime): Counted {
  const searches: (readonly [TaskFilter, PageRequest])[] = []
  const counts: TaskFilter[] = []
  return {
    searches,
    counts,
    reads: {
      searchOpenTasks: (filter, page) => {
        searches.push([filter, page])
        return runtime.searchOpenTasks(filter, page)
      },
      countOpenTasks: (filter) => {
        counts.push(filter)
        return runtime.countOpenTasks(filter)
      },
    },
  }
}

const read = (scope: TaskFilter, reads: TaskListReads, after?: PageCursor) =>
  TaskList.read(
    "conformance",
    { scope, ...(after === undefined ? {} : { after }) },
    reads,
    () => ScreenWorld.AS_OF,
  )

describe("the task list's reads", () => {
  test("read a page of 50 open tasks and their count, the time asked once first", async () => {
    const { reads, searches, counts } = counted(ScreenWorld.world())
    const times: number[] = []

    await TaskList.read("conformance", { scope: {} }, reads, () => {
      times.push(searches.length + counts.length)
      return ScreenWorld.AS_OF
    })

    expect(times).toEqual([0])
    expect(searches).toStrictEqual([[{}, { limit: 50 }]])
    expect(counts).toStrictEqual([{}])
  })

  test("read a later page after its cursor, and count the scope anew", async () => {
    const { reads, searches, counts } = counted(ScreenWorld.world())
    const after = PageCursor("50")

    await read({}, reads, after)

    expect(searches).toStrictEqual([[{}, { limit: 50, after }]])
    expect(counts).toStrictEqual([{}])
  })

  test("read a process in a tenant, a version, an element and an instance by the scope in both reads", async () => {
    const { reads, searches, counts } = counted(ScreenWorld.world())
    const inTenant = { bpmnProcessId: ORDER, tenantId: TenantId("eu") }
    const narrow = {
      definitionId: DefinitionId("pulse-order:1"),
      elementId: REVIEW,
      instanceId: InstanceId("fake-ORD-1001"),
    }

    await read(inTenant, reads)
    await read(narrow, reads)

    expect(searches).toStrictEqual([
      [inTenant, { limit: 50 }],
      [narrow, { limit: 50 }],
    ])
    expect(counts).toStrictEqual([inTenant, narrow])
  })

  test("never hand the scope itself to a read, which a reader may change", async () => {
    const scope = { bpmnProcessId: ORDER }
    const { reads, searches, counts } = counted(ScreenWorld.world())

    await read(scope, reads)

    expect([searches[0]?.[0], ...counts].every((filter) => filter !== scope)).toBe(true)
    expect(scope).toStrictEqual({ bpmnProcessId: ORDER })
  })

  test("fail where the page or the count fails, as thrown", async () => {
    const refused = new RuntimeError("unreachable", "the engine is down")
    const page = ScreenWorld.world({ searchOpenTasks: () => Promise.reject(refused) })
    const count = ScreenWorld.world({ countOpenTasks: () => Promise.reject(refused) })

    for (const runtime of [page, count]) {
      await expect(read({}, runtime)).rejects.toBe(refused)
    }
  })
})

describe("the task list's model", () => {
  test("lists the world's open tasks oldest first, with their exact count", async () => {
    const model = await read({}, ScreenWorld.world())

    expect(model).toMatchObject({
      engine: "conformance",
      asOf: ScreenWorld.AS_OF,
      scope: {},
      next: undefined,
      part: false,
      count: { count: 2 },
    })
    expect(model.rows.map(({ instanceId }) => instanceId)).toEqual([
      "fake-ORD-1001",
      "fake-ORD-2001",
    ])
    const created = model.rows.map(({ createdAt }) => createdAt)
    expect([...created].sort()).toEqual(created)
  })

  test("narrows to a version, an element and an instance as the contract does", async () => {
    const runtime = ScreenWorld.world()

    const version = await read({ definitionId: DefinitionId("pulse-order:2") }, runtime)
    const element = await read({ elementId: REVIEW }, runtime)
    const instance = await read({ instanceId: InstanceId("fake-ORD-1001") }, runtime)
    const elsewhere = await read({ elementId: ElementId("Activity_ChargePayment") }, runtime)

    expect(version.rows.map(({ instanceId }) => instanceId)).toEqual(["fake-ORD-2001"])
    expect(element.count).toStrictEqual({ count: 2 })
    expect(instance.rows.map(({ instanceId }) => instanceId)).toEqual(["fake-ORD-1001"])
    expect(elsewhere).toMatchObject({ rows: [], count: { count: 0 } })
  })

  test("keep a count the engine stopped at as a lower bound, the page's cursor and its part", async () => {
    const next = PageCursor("50:abc")
    const runtime = ScreenWorld.world({
      searchOpenTasks: (filter, page) =>
        ScreenWorld.world()
          .searchOpenTasks(filter, page)
          .then((found) => ({ ...found, next, part: true as const })),
      countOpenTasks: () => Promise.resolve({ count: 10_000, atLeast: true }),
    })

    const model = await read({}, runtime)

    expect(model).toMatchObject({ next, part: true, count: { count: 10_000, atLeast: true } })
  })

  test("build a model from reads a surface holds already, a page and the count", () => {
    const page = { items: [], next: PageCursor("7") }

    expect(
      TaskList.of({
        engine: "conformance",
        asOf: ScreenWorld.AS_OF,
        scope: { bpmnProcessId: ORDER, tenantId: null },
        page,
        count: { count: 0 },
      }),
    ).toStrictEqual({
      engine: "conformance",
      asOf: ScreenWorld.AS_OF,
      scope: { bpmnProcessId: ORDER, tenantId: null },
      rows: [],
      next: PageCursor("7"),
      part: false,
      count: { count: 0 },
    })
  })
})
