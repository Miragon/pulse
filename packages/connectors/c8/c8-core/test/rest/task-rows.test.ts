import { describe, expect, test } from "vitest"
import { clientWith, page, type SearchBody } from "../support/fake-transport.js"
import { ENDED_AT, STARTED_AT } from "../support/rows.js"
import { OPEN_STATES, taskRow } from "../support/task-cluster.js"

const TASKS = "POST /user-tasks/search"

describe("the cluster's user task search", () => {
  test("asks for the open tasks of the filter it is given, oldest first, in a window", async () => {
    const { camunda, client } = clientWith([{ route: TASKS, answer: page([]) }])

    await client.openTasks({ processInstanceKey: "200" }, { limit: 50, after: "c1" })

    expect(camunda.bodiesOf(TASKS) as SearchBody[]).toStrictEqual([
      {
        filter: { processInstanceKey: "200", state: { $in: OPEN_STATES } },
        sort: [{ field: "creationDate", order: "ASC" }],
        page: { limit: 50, after: "c1" },
      },
    ])
  })

  test("asks for the same open states as an instance's waits do", async () => {
    const { camunda, client } = clientWith([{ route: TASKS, answer: page([]) }])

    await client.openTasks({}, { limit: 0 })
    await client.userTasks("200")

    const [search, waits] = camunda.bodiesOf(TASKS) as SearchBody[]
    expect(search?.filter.state).toStrictEqual(waits?.filter.state)
  })

  test("reads a row's key, element, name, instance, version, tenant, dates, priority and assignee, and a capped total", async () => {
    const row = taskRow("7", {
      assignee: "demo",
      dueDate: ENDED_AT,
      followUpDate: ENDED_AT,
      priority: 80,
    })
    const { client } = clientWith([
      { route: TASKS, answer: page([row], { totalItems: 10_000, hasMoreTotalItems: true }) },
    ])

    expect(await client.openTasks({}, { limit: 1 })).toStrictEqual({
      items: [
        {
          elementInstanceKey: "300",
          assignee: "demo",
          dueDate: ENDED_AT,
          key: "7",
          elementId: "Review",
          name: "Review order",
          instanceKey: "200",
          definitionKey: "100",
          bpmnProcessId: "order",
          version: 2,
          definitionName: "Order",
          tenantId: "<default>",
          createdAt: STARTED_AT,
          followUpDate: ENDED_AT,
          priority: 80,
        },
      ],
      total: 10_000,
      capped: true,
    })
  })

  test("reads an instance's open tasks with what the cluster names of them, and no more", async () => {
    const { client } = clientWith([
      { route: TASKS, answer: page([taskRow("7"), { elementInstanceKey: "301" }]) },
    ])

    const { items } = await client.userTasks("200")

    expect(items[0]).toMatchObject({ key: "7", createdAt: STARTED_AT, priority: 50 })
    expect(items[1]).toStrictEqual({ elementInstanceKey: "301" })
  })

  test.each([
    ["without its key", { userTaskKey: null }, "userTaskKey is missing"],
    ["without its element", { elementId: null }, "elementId is missing"],
    ["without its instance", { processInstanceKey: null }, "processInstanceKey is missing"],
    ["without its version", { processDefinitionKey: null }, "processDefinitionKey is missing"],
    ["without its process", { processDefinitionId: null }, "processDefinitionId is missing"],
    [
      "without its version number",
      { processDefinitionVersion: null },
      "processDefinitionVersion is missing",
    ],
    ["without its creation", { creationDate: null }, "creationDate is missing"],
    ["with a priority of another type", { priority: "50" }, "priority is not a number"],
  ])("refuses a row %s", async (_name, extra, message) => {
    const { client } = clientWith([{ route: TASKS, answer: page([taskRow("7", extra)]) }])

    await expect(client.openTasks({}, { limit: 1 })).rejects.toMatchObject({
      name: "UnexpectedAnswerError",
      message,
    })
  })
})
