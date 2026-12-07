import { BpmnProcessId, ElementId, PageCursor } from "@miragon/pulse-engine-core"
import { describe, expect, it } from "vitest"
import {
  type FakeTask,
  ORDER_1,
  taskPort,
  taskReaderOver,
} from "../testing/task-reader.test-support.js"

const REVIEW = "Activity_Review"
const AT = (minute: number) => `2026-10-21T18:${String(minute).padStart(2, "0")}:00.000+0000`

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

/** A task outside any process instance: a standalone one, or a case task at `key`. */
function outside(id: string, minute: number, key?: string): FakeTask {
  const fields = key === undefined ? {} : { taskDefinitionKey: key, caseInstanceId: "c1" }
  return { id, created: AT(minute), name: "Call the customer", ...fields }
}

const ids = (items: readonly { readonly id: string }[]) => items.map(({ id }) => id)
const operationsOf = (port: ReturnType<typeof taskPort>) =>
  port.calls.map(({ operationId }) => operationId)

describe("TaskReader, the tasks outside any process instance", () => {
  const tasks = [task("t-1", 3), outside("s-1", 1), outside("c-1", 2, REVIEW)]

  it("are in an engine-wide read and its count, naming no instance, version or element", async () => {
    const reader = taskReaderOver(taskPort(tasks))

    const page = await reader.search({}, { limit: 5 })

    expect(ids(page.items)).toEqual(["s-1", "c-1", "t-1"])
    expect(page.items.slice(0, 2)).toStrictEqual([
      { id: "s-1", createdAt: "2026-10-21T18:01:00.000Z" },
      { id: "c-1", createdAt: "2026-10-21T18:02:00.000Z" },
    ])
    expect(await reader.count({})).toStrictEqual({ count: 3 })
    expect(await reader.count({ tenantId: null })).toStrictEqual({ count: 3 })
  })

  it("are in no process's read, by the engine's own filter", async () => {
    const port = taskPort(tasks)
    const reader = taskReaderOver(port)
    const filter = { bpmnProcessId: BpmnProcessId("order"), elementId: ElementId(REVIEW) }

    expect(ids((await reader.search(filter, { limit: 5 })).items)).toEqual(["t-1"])
    expect(await reader.count(filter)).toStrictEqual({ count: 1 })
    expect(operationsOf(port)).toEqual(["queryTasks", "getProcessDefinitions", "getTasksCount"])
  })

  it("are left out of an element's read alone, the case task of its key among them, its count walked", async () => {
    const port = taskPort(tasks)
    const reader = taskReaderOver(port)
    const filter = { elementId: ElementId(REVIEW) }

    expect(ids((await reader.search(filter, { limit: 5 })).items)).toEqual(["t-1"])
    expect(await reader.count(filter)).toStrictEqual({ count: 1 })
    const walked = port.calls.filter(({ operationId }) => operationId === "getTasks")
    expect(walked.map(({ input }) => input.query)).toEqual([
      {
        taskDefinitionKey: REVIEW,
        sortBy: "id",
        sortOrder: "asc",
        firstResult: "0",
        maxResults: "500",
      },
    ])
    expect(operationsOf(port)).not.toContain("getTasksCount")
  })

  it("fill an element's page from further windows", async () => {
    const cases = Array.from({ length: 4 }, (_, index) => outside(`c-${String(index)}`, 1, REVIEW))
    const reader = taskReaderOver(taskPort([...cases, task("t-1", 2), task("t-2", 3)]))
    const filter = { elementId: ElementId(REVIEW) }

    const first = await reader.search(filter, { limit: 1 })
    const second = await reader.search(filter, { limit: 1, after: first.next ?? PageCursor("x") })

    expect([ids(first.items), first.next]).toEqual([["t-1"], "5"])
    expect([ids(second.items), second.next]).toEqual([["t-2"], undefined])
  })

  it("leave an element's count alone a lower bound past 5,000 tasks, read in ten full requests and one of a row", async () => {
    const many = Array.from({ length: 5_001 }, (_, index) => task(`t-${String(index)}`, 1))
    const port = taskPort(many)
    const reader = taskReaderOver(port)

    expect(await reader.count({ elementId: ElementId(REVIEW) })).toStrictEqual({
      count: 5_000,
      atLeast: true,
    })
    const walked = port.calls.filter(({ operationId }) => operationId === "getTasks")
    expect(walked.map(({ input }) => input.query.maxResults)).toEqual([
      ...Array.from({ length: 10 }, () => "500"),
      "1",
    ])
  })
})
