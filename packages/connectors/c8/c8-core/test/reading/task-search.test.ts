import {
  BpmnProcessId,
  DefinitionId,
  ElementId,
  InstanceId,
  PageCursor,
  TenantId,
} from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { TaskSearch } from "../../src/reading/task-search.js"
import { clientWith, page, type SearchBody } from "../support/fake-transport.js"
import { jobSearchOver } from "../support/job-cluster.js"
import { ENDED_AT, STARTED_AT } from "../support/rows.js"
import { OPEN_STATES, type TaskRow, taskRow, taskSearchOver } from "../support/task-cluster.js"

const TASKS = "POST /user-tasks/search"
const NO_JOB_WORKER_TASKS = { route: "POST /jobs/search", answer: jobSearchOver([]) }
const AT = (second: number) => `2026-11-05T10:00:0${String(second)}.000Z`

const WORLD: readonly TaskRow[] = [
  taskRow("13", { creationDate: AT(3) }),
  taskRow("11", { creationDate: AT(1), state: "ASSIGNING" }),
  taskRow("12", { creationDate: AT(2), state: "COMPLETED", completionDate: AT(4) }),
  taskRow("14", { creationDate: AT(4), state: "CANCELED" }),
  taskRow("15", { creationDate: AT(5), state: "COMPLETING" }),
  taskRow("16", { creationDate: AT(6), state: "FAILED" }),
]

function searchOver(rows: readonly TaskRow[], counted?: number) {
  const { camunda, client } = clientWith([
    { route: TASKS, answer: taskSearchOver(rows, counted) },
    NO_JOB_WORKER_TASKS,
  ])
  const bodies = () => camunda.bodiesOf(TASKS) as SearchBody[]
  return { camunda, bodies, tasks: new TaskSearch(client) }
}

const idsOf = (items: readonly { readonly id: string }[]) => items.map(({ id }) => id)

describe("the open user tasks of a cluster", () => {
  test("are those in an open state, oldest first: a completed, canceled or failed one left out", async () => {
    const { tasks, bodies } = searchOver(WORLD)

    const found = await tasks.search({}, { limit: 10 })

    expect(idsOf(found.items)).toEqual(["11", "13", "15"])
    expect(found.next).toBeUndefined()
    expect(await tasks.count({})).toStrictEqual({ count: 3 })
    expect(bodies().map(({ filter, page: window }) => [filter, window])).toStrictEqual([
      [{ state: { $in: OPEN_STATES } }, { limit: 10 }],
      [{ state: { $in: OPEN_STATES } }, { limit: 0 }],
    ])
  })

  test("come in pages by the cluster's cursor, every page but the last at its limit", async () => {
    const { tasks, bodies } = searchOver(WORLD)

    const first = await tasks.search({}, { limit: 2 })
    const second = await tasks.search({}, { limit: 2, after: first.next ?? PageCursor("none") })

    expect([idsOf(first.items), first.next]).toEqual([["11", "13"], "2:2"])
    expect([idsOf(second.items), second.next]).toEqual([["15"], undefined])
    expect(bodies().map(({ page: window }) => window)).toStrictEqual([
      { limit: 2 },
      { limit: 2, after: "2" },
    ])
  })

  test("end on a full page when the cluster holds no more", async () => {
    const { tasks } = searchOver(WORLD)

    const found = await tasks.search({}, { limit: 3 })

    expect(idsOf(found.items)).toEqual(["11", "13", "15"])
    expect(found.next).toBeUndefined()
  })

  test("go on past a capped total, which the count reports as a lower bound", async () => {
    const { tasks } = searchOver(WORLD, 2)

    const first = await tasks.search({}, { limit: 2 })
    const second = await tasks.search({}, { limit: 2, after: first.next ?? PageCursor("none") })

    expect(first.next).toBe("2:2")
    expect(idsOf(second.items)).toEqual(["15"])
    expect(await tasks.count({})).toStrictEqual({ count: 2, atLeast: true })
  })

  test.each([
    ["names no cursor", 1, { totalItems: 5 }],
    ["answers a short page, whatever its total", 2, { totalItems: 5, endCursor: "1" }],
  ])("end where the cluster %s", async (_name, limit, extra) => {
    const { client } = clientWith([
      { route: TASKS, answer: page([taskRow("7")], extra) },
      NO_JOB_WORKER_TASKS,
    ])

    const found = await new TaskSearch(client).search({}, { limit })

    expect(found).toStrictEqual({ items: [expect.objectContaining({ id: "7" })] })
  })

  test("name their instance, version, element, name, creation, priority, assignee and dates", async () => {
    const row = taskRow("7", { assignee: "demo", dueDate: ENDED_AT, followUpDate: ENDED_AT })
    const { tasks } = searchOver([row, taskRow("8", { name: null, priority: null })])

    const { items } = await tasks.search({}, { limit: 2 })

    expect(items).toStrictEqual([
      {
        id: "7",
        instanceId: "200",
        definition: {
          id: "100",
          bpmnProcessId: "order",
          tenantId: null,
          version: 2,
          name: "Order",
        },
        elementId: "Review",
        createdAt: STARTED_AT,
        elementName: "Review order",
        assignee: "demo",
        dueAt: ENDED_AT,
        followUpAt: ENDED_AT,
        priority: 50,
      },
      {
        id: "8",
        instanceId: "200",
        definition: {
          id: "100",
          bpmnProcessId: "order",
          tenantId: null,
          version: 2,
          name: "Order",
        },
        elementId: "Review",
        createdAt: STARTED_AT,
      },
    ])
  })

  test("of a process in a tenant, a version, an element and an instance are those alone", async () => {
    const rows = [
      taskRow("1"),
      taskRow("2", { tenantId: "north" }),
      taskRow("3", { processDefinitionKey: "101" }),
      taskRow("4", { elementId: "Approve" }),
      taskRow("5", { processInstanceKey: "201" }),
      taskRow("6", { processDefinitionId: "invoice" }),
    ]
    const { tasks } = searchOver(rows)
    const scope = {
      bpmnProcessId: BpmnProcessId("order"),
      tenantId: null,
      definitionId: DefinitionId("100"),
      elementId: ElementId("Review"),
      instanceId: InstanceId("200"),
    }
    const inNorth = { bpmnProcessId: BpmnProcessId("order"), tenantId: TenantId("north") }

    expect(idsOf((await tasks.search(scope, { limit: 10 })).items)).toEqual(["1"])
    expect(await tasks.count(scope)).toStrictEqual({ count: 1 })
    expect(idsOf((await tasks.search(inNorth, { limit: 10 })).items)).toEqual(["2"])
    expect(await tasks.count({ elementId: ElementId("Approve") })).toStrictEqual({ count: 1 })
  })

  test("are asked for nothing by a key no task can have", async () => {
    const { camunda, client } = clientWith([])
    const tasks = new TaskSearch(client)

    expect(await tasks.search({ instanceId: InstanceId("x") }, { limit: 10 })).toStrictEqual({
      items: [],
    })
    expect(await tasks.count({ definitionId: DefinitionId("order:1") })).toStrictEqual({ count: 0 })
    expect(camunda.requests).toEqual([])
  })
})
