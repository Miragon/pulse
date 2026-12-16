import { BpmnProcessId, InstanceId } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import type { C8WordsOf } from "../src/c8-failures.js"
import { C8Runtime } from "../src/c8-runtime.js"
import { FakeCamundaRest, problem, type RestRoute, TOPOLOGY } from "./support/fake-transport.js"
import { jobRow, jobSearchOver } from "./support/job-cluster.js"
import { taskRow, taskSearchOver } from "./support/task-cluster.js"

const TASKS = "POST /user-tasks/search"
const JOBS = "POST /jobs/search"
const JOB_WORKER_TASK = { type: "io.camunda.zeebe:userTask", elementId: "Approve" }
const IN_ITS_OWN_WORDS: C8WordsOf = (error, kind) => ({ message: `${kind}: ${String(error)}` })

function runtimeWith(routes: readonly RestRoute[]) {
  const camunda = new FakeCamundaRest(routes)
  return { camunda, runtime: C8Runtime.over(camunda, { wordsOf: IN_ITS_OWN_WORDS }) }
}

describe("the open user tasks of the C8 runtime", () => {
  test("are searched and counted after the version floor, the job-worker tasks in one more request", async () => {
    const { camunda, runtime } = runtimeWith([
      TOPOLOGY,
      { route: TASKS, answer: taskSearchOver([taskRow("7"), taskRow("8")]) },
      { route: JOBS, answer: jobSearchOver([jobRow("9", JOB_WORKER_TASK)]) },
    ])

    const found = await runtime.searchOpenTasks({ instanceId: InstanceId("200") }, { limit: 10 })

    expect(found.items.map(({ id, instanceId }) => [id, instanceId])).toEqual([
      ["7", "200"],
      ["8", "200"],
    ])
    expect(found.part).toBe(true)
    expect(await runtime.countOpenTasks({})).toStrictEqual({ count: 3 })
    expect(camunda.requests.map(({ route }) => route).toSorted()).toEqual(
      ["GET /topology", TASKS, JOBS, TASKS, JOBS].toSorted(),
    )
  })

  test("count a job-worker task whose job ran out of retries, as its process's jobs without retries count it", async () => {
    const outOfRetries = jobRow("9", { ...JOB_WORKER_TASK, state: "FAILED", retries: 0 })
    const { runtime } = runtimeWith([
      TOPOLOGY,
      { route: TASKS, answer: taskSearchOver([]) },
      { route: JOBS, answer: jobSearchOver([outOfRetries, jobRow("10")]) },
    ])
    const order = BpmnProcessId("order")

    expect(await runtime.countOpenTasks({ bpmnProcessId: order })).toStrictEqual({ count: 1 })
    expect(await runtime.countJobs({ bpmnProcessId: order, withoutRetries: true })).toStrictEqual({
      count: 1,
    })
  })

  test.each([
    ["the user task search", TASKS, JOBS],
    ["the job-worker tasks' count", JOBS, TASKS],
  ])(
    "fail with the kind of the cluster's answer to %s, in the surface's words",
    async (_read, refused, answered) => {
      const { runtime } = runtimeWith([
        TOPOLOGY,
        { route: refused, answer: problem(403, "FORBIDDEN", "Unauthorized to perform operation") },
        { route: answered, answer: { items: [], page: { totalItems: 0 } } },
      ])

      await expect(runtime.countOpenTasks({})).rejects.toMatchObject({
        name: "RuntimeError",
        failure: "forbidden",
      })
      await expect(runtime.searchOpenTasks({}, { limit: 10 })).rejects.toMatchObject({
        failure: "forbidden",
      })
    },
  )
})
