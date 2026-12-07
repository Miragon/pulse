import {
  BpmnProcessId,
  ElementId,
  InstanceId,
  PageCursor,
  TenantId,
} from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { TaskSearch } from "../../src/reading/task-search.js"
import { clientWith, type SearchBody } from "../support/fake-transport.js"
import { type JobRow, jobRow, jobSearchOver } from "../support/job-cluster.js"
import { ENDED_AT } from "../support/rows.js"
import { type TaskRow, taskRow, taskSearchOver } from "../support/task-cluster.js"

const TASKS = "POST /user-tasks/search"
const JOBS = "POST /jobs/search"
const USER_TASK_JOB = "io.camunda.zeebe:userTask"

const jobWorkerTask = (key: string, extra: object = {}): JobRow =>
  jobRow(key, { type: USER_TASK_JOB, retries: 1, elementId: "Approve", ...extra })

const CLUSTER: readonly JobRow[] = [
  jobWorkerTask("21"),
  jobWorkerTask("22", { processInstanceKey: "201", tenantId: "north" }),
  jobWorkerTask("23", { state: "COMPLETED", endTime: ENDED_AT }),
  jobWorkerTask("24", { kind: "EXECUTION_LISTENER" }),
  jobRow("25", { elementId: "Approve" }),
  jobWorkerTask("26", { state: "FAILED", retries: 0 }),
]

function clusterOf(tasks: readonly TaskRow[], jobs: readonly JobRow[], counted?: number) {
  const { camunda, client } = clientWith([
    { route: TASKS, answer: taskSearchOver(tasks, counted) },
    { route: JOBS, answer: jobSearchOver(jobs, counted) },
  ])
  return { camunda, tasks: new TaskSearch(client) }
}

const idsOf = (items: readonly { readonly id: string }[]) => items.map(({ id }) => id)

describe("the open user tasks of a cluster that runs job-worker user tasks", () => {
  test("count its Camunda user tasks and its open job-worker tasks together", async () => {
    const { tasks, camunda } = clusterOf([taskRow("11"), taskRow("12")], CLUSTER)

    expect(await tasks.count({})).toStrictEqual({ count: 5 })
    expect(await tasks.count({ instanceId: InstanceId("200") })).toStrictEqual({ count: 4 })
    expect(await tasks.count({ elementId: ElementId("Review") })).toStrictEqual({ count: 2 })
    expect(await tasks.count({ elementId: ElementId("Approve") })).toStrictEqual({ count: 3 })
    expect(
      await tasks.count({ bpmnProcessId: BpmnProcessId("order"), tenantId: TenantId("north") }),
    ).toStrictEqual({ count: 1 })
    expect((camunda.bodiesOf(JOBS) as SearchBody[]).at(-1)).toStrictEqual({
      filter: {
        endTime: { $exists: false },
        state: { $neq: "ERROR_THROWN" },
        processDefinitionId: "order",
        tenantId: "north",
        type: USER_TASK_JOB,
        kind: "BPMN_ELEMENT",
      },
      sort: [
        { field: "retries", order: "ASC" },
        { field: "jobKey", order: "ASC" },
      ],
      page: { limit: 0 },
    })
  })

  test.each([
    ["the user tasks", [taskRow("11"), taskRow("12")], [jobWorkerTask("21")]],
    ["the job-worker tasks", [taskRow("11")], [jobWorkerTask("21"), jobWorkerTask("22")]],
  ])("count a lower bound where the cluster stops counting %s", async (_name, rows, jobs) => {
    const { tasks } = clusterOf(rows, jobs, 1)

    expect(await tasks.count({})).toStrictEqual({ count: 2, atLeast: true })
  })

  test("list the Camunda user tasks alone, each page a part where a job-worker task waits", async () => {
    const { tasks } = clusterOf([taskRow("11"), taskRow("12"), taskRow("13")], CLUSTER)

    const first = await tasks.search({}, { limit: 2 })
    const second = await tasks.search({}, { limit: 2, after: first.next ?? PageCursor("none") })

    expect(first).toMatchObject({ next: "2:2", part: true })
    expect(idsOf(first.items)).toEqual(["11", "12"])
    expect(second).toStrictEqual({ items: [expect.objectContaining({ id: "13" })], part: true })
  })

  test("list none but a part where only job-worker tasks wait", async () => {
    const { tasks } = clusterOf([taskRow("11")], CLUSTER)

    expect(await tasks.search({ elementId: ElementId("Approve") }, { limit: 10 })).toStrictEqual({
      items: [],
      part: true,
    })
  })

  test("list a whole page where the scope holds no open job-worker task", async () => {
    const { tasks } = clusterOf(
      [taskRow("11"), taskRow("12", { processInstanceKey: "202" })],
      [
        jobWorkerTask("23", { processInstanceKey: "202", state: "COMPLETED", endTime: ENDED_AT }),
        jobWorkerTask("24", { processInstanceKey: "202", kind: "TASK_LISTENER" }),
      ],
    )

    const found = await tasks.search({ instanceId: InstanceId("202") }, { limit: 10 })

    expect(found).toStrictEqual({ items: [expect.objectContaining({ id: "12" })] })
  })
})
