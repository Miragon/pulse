import {
  BpmnProcessId,
  DefinitionId,
  ElementId,
  InstanceId,
  PageCursor,
  TenantId,
} from "@miragon/pulse-engine-core"
import { describe, expect, it } from "vitest"
import { fakePort } from "../testing/fake-port.js"
import {
  type FakeTask,
  ORDER_1,
  taskPort,
  taskReaderOver,
} from "../testing/task-reader.test-support.js"
import { DefinitionReader } from "./definition-reader.js"
import { TaskReader } from "./task-reader.js"

const REVIEW = "Activity_Review"
const AT = (minute: number) => `2026-10-21T18:0${String(minute)}:00.000+0000`

/** A task of instance `p1` of order@1 at the review, created at `minute`. */
function task(id: string, minute: number, fields: Partial<FakeTask> = {}): FakeTask {
  return {
    id,
    created: AT(minute),
    processInstanceId: "p1",
    processDefinitionId: ORDER_1.id,
    processKey: ORDER_1.key,
    taskDefinitionKey: REVIEW,
    ...fields,
  }
}

const ids = (items: readonly { readonly id: string }[]) => items.map(({ id }) => id)

describe("TaskReader.search, the order and its pages", () => {
  const tasks = [task("t-3", 2), task("t-1", 1), task("t-b", 3), task("t-a", 3), task("t-2", 1)]

  it("asks for the oldest first and then by id, and pages them by offset", async () => {
    const port = taskPort(tasks)
    const reader = taskReaderOver(port)

    const first = await reader.search({}, { limit: 2 })
    const second = await reader.search({}, { limit: 2, after: first.next ?? PageCursor("x") })
    const last = await reader.search({}, { limit: 2, after: second.next ?? PageCursor("x") })

    expect([ids(first.items), first.next]).toEqual([["t-1", "t-2"], "2"])
    expect([ids(second.items), second.next]).toEqual([["t-3", "t-a"], "4"])
    expect([ids(last.items), last.next]).toEqual([["t-b"], undefined])
    const asked = port.calls.filter((call) => call.operationId === "queryTasks")
    expect(asked.map(({ input }) => input.query)).toEqual([
      { firstResult: "0", maxResults: "3" },
      { firstResult: "2", maxResults: "3" },
      { firstResult: "4", maxResults: "3" },
    ])
    expect(asked[0]?.input).toStrictEqual({
      pathArgs: [],
      query: { firstResult: "0", maxResults: "3" },
      body: {
        sorting: [
          { sortBy: "created", sortOrder: "asc" },
          { sortBy: "id", sortOrder: "asc" },
        ],
      },
    })
  })

  it("fails a cursor of no offset before anything is read", async () => {
    const port = taskPort(tasks)

    await expect(
      taskReaderOver(port).search({}, { limit: 2, after: PageCursor("x") }),
    ).rejects.toThrow(RangeError)
    expect(port.calls).toEqual([])
  })
})

describe("TaskReader, the filter", () => {
  const tasks = [
    task("t-1", 1),
    task("t-2", 2, { processInstanceId: "p2", taskDefinitionKey: "Activity_Approve" }),
    task("t-3", 3, { processDefinitionId: "order:2:b", processInstanceId: "p3" }),
    task("t-4", 4, { processKey: "invoice", processDefinitionId: "invoice:1:c" }),
  ]

  it("asks for a process, a version, an instance and an element by the engine's names", async () => {
    const port = taskPort(tasks)
    const reader = taskReaderOver(port)
    const filter = {
      bpmnProcessId: BpmnProcessId("order"),
      definitionId: DefinitionId(ORDER_1.id),
      instanceId: InstanceId("p2"),
      elementId: ElementId("Activity_Approve"),
    }
    const named = {
      processDefinitionKey: "order",
      processDefinitionId: ORDER_1.id,
      processInstanceId: "p2",
      taskDefinitionKey: "Activity_Approve",
    }

    expect(ids((await reader.search(filter, { limit: 5 })).items)).toEqual(["t-2"])
    expect(await reader.count(filter)).toStrictEqual({ count: 1 })
    expect(port.calls[0]?.input.body).toMatchObject(named)
    expect(port.calls.at(-1)).toStrictEqual({
      operationId: "getTasksCount",
      input: { pathArgs: [], query: named },
    })
  })

  it.each([
    ["a process", { bpmnProcessId: BpmnProcessId("order") }, ["t-1", "t-2", "t-3"]],
    ["a version", { definitionId: DefinitionId("order:2:b") }, ["t-3"]],
    ["an instance", { instanceId: InstanceId("p1") }, ["t-1", "t-4"]],
  ])(
    "finds the tasks of %s alone and counts them as the engine does",
    async (_name, filter, found) => {
      const port = taskPort(tasks)
      const reader = taskReaderOver(port)

      expect(ids((await reader.search(filter, { limit: 5 })).items)).toEqual(found)
      expect(await reader.count(filter)).toStrictEqual({ count: found.length })
      expect(port.calls.map(({ operationId }) => operationId)).toContain("getTasksCount")
    },
  )

  it("refuses an id no engine assigns before anything is sent", async () => {
    const port = taskPort(tasks)
    const reader = taskReaderOver(port)

    await expect(reader.search({ instanceId: InstanceId("p 1") }, { limit: 5 })).rejects.toThrow(
      '"p 1" as an identifier is not accepted',
    )
    await expect(reader.count({ bpmnProcessId: BpmnProcessId("a/b") })).rejects.toThrow(
      '"a/b" as an identifier is not accepted',
    )
    expect(port.calls).toEqual([])
  })
})

describe("TaskReader, a tenant", () => {
  const label = { processKey: "label", processDefinitionId: "label:1:t" }
  const tasks = [
    task("t-1", 1, { ...label, tenantId: "t1" }),
    task("t-2", 2, { ...label, tenantId: "t2" }),
    task("t-3", 3, label),
  ]

  it.each([
    [TenantId("t1"), { tenantIdIn: ["t1"] }, { tenantIdIn: "t1" }, ["t-1"]],
    [null, { withoutTenantId: true }, { withoutTenantId: "true" }, ["t-3"]],
  ] as const)("%s reads one tenant's tasks", async (tenantId, body, query, found) => {
    const port = taskPort(tasks)
    const reader = taskReaderOver(port)
    const filter = { bpmnProcessId: BpmnProcessId("label"), tenantId }

    const page = await reader.search(filter, { limit: 5 })

    expect([ids(page.items), await reader.count(filter)]).toEqual([found, { count: 1 }])
    expect(port.calls[0]?.input.body).toMatchObject(body)
    expect(port.calls.at(-1)?.input.query).toEqual({ processDefinitionKey: "label", ...query })
  })

  it("reads every tenant's without one", async () => {
    const page = await taskReaderOver(taskPort(tasks)).search({}, { limit: 5 })

    expect(ids(page.items)).toEqual(["t-1", "t-2", "t-3"])
  })
})

describe("TaskReader, a task as the search lists it", () => {
  it("names its instance, version, element and name, assignee, dates and priority", async () => {
    const tasks = [
      task("t-1", 1, {
        name: "Review order",
        assignee: "demo",
        due: AT(5),
        followUp: AT(4),
        priority: 80,
      }),
      { id: "t-2", created: AT(2), processInstanceId: "p1", processDefinitionId: "order:9:gone" },
    ]
    const port = taskPort(tasks)

    const page = await taskReaderOver(port).search({}, { limit: 5 })

    const definition = { id: ORDER_1.id, bpmnProcessId: "order", tenantId: null, version: 1 }
    expect(page.items).toStrictEqual([
      {
        id: "t-1",
        createdAt: "2026-10-21T18:01:00.000Z",
        instanceId: "p1",
        definition: { ...definition, name: "Order" },
        elementId: REVIEW,
        elementName: "Review order",
        assignee: "demo",
        dueAt: "2026-10-21T18:05:00.000Z",
        followUpAt: "2026-10-21T18:04:00.000Z",
        priority: 80,
      },
      { id: "t-2", createdAt: "2026-10-21T18:02:00.000Z", instanceId: "p1" },
    ])
    const read = port.calls.filter(({ operationId }) => operationId === "getProcessDefinitions")
    expect(read.map(({ input }) => input.query.processDefinitionIdIn)).toEqual([
      `${ORDER_1.id},order:9:gone`,
    ])
  })

  it.each([
    ["a task without its creation", [{ id: "t-1" }], { count: 1 }, "created is missing"],
    ["no task list", {}, { count: 1 }, "tasks is not a list"],
  ])("fails %s, naming what is wrong", async (_name, tasks, count, message) => {
    const port = fakePort({ queryTasks: () => tasks, getTasksCount: () => count })
    const reader = new TaskReader(port, new DefinitionReader(port))

    await expect(reader.search({}, { limit: 5 })).rejects.toMatchObject({
      failure: "unexpectedResponse",
      message: expect.stringContaining(message),
    })
  })

  it.each([
    ["a count without its number", {}, "count is missing"],
    ["no count", [], "task count is not an object"],
  ])("fails %s, naming what is wrong", async (_name, answer, message) => {
    const port = fakePort({ getTasksCount: () => answer })
    const reader = new TaskReader(port, new DefinitionReader(port))

    await expect(reader.count({})).rejects.toMatchObject({
      failure: "unexpectedResponse",
      message: expect.stringContaining(message),
    })
  })
})
