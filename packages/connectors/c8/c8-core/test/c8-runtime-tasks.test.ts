import { InstanceId } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import type { C8WordsOf } from "../src/c8-failures.js"
import { C8Runtime } from "../src/c8-runtime.js"
import { FakeCamundaRest, problem, type RestRoute, TOPOLOGY } from "./support/fake-transport.js"
import { taskRow, taskSearchOver } from "./support/task-cluster.js"

const TASKS = "POST /user-tasks/search"
const IN_ITS_OWN_WORDS: C8WordsOf = (error, kind) => ({ message: `${kind}: ${String(error)}` })

function runtimeWith(routes: readonly RestRoute[]) {
  const camunda = new FakeCamundaRest(routes)
  return { camunda, runtime: C8Runtime.over(camunda, { wordsOf: IN_ITS_OWN_WORDS }) }
}

describe("the open user tasks of the C8 runtime", () => {
  test("are searched and counted after the version floor, each in one request", async () => {
    const { camunda, runtime } = runtimeWith([
      TOPOLOGY,
      { route: TASKS, answer: taskSearchOver([taskRow("7"), taskRow("8")]) },
    ])

    const found = await runtime.searchOpenTasks({ instanceId: InstanceId("200") }, { limit: 10 })

    expect(found.items.map(({ id, instanceId }) => [id, instanceId])).toEqual([
      ["7", "200"],
      ["8", "200"],
    ])
    expect(await runtime.countOpenTasks({})).toStrictEqual({ count: 2 })
    expect(camunda.requests.map(({ route }) => route)).toEqual(["GET /topology", TASKS, TASKS])
  })

  test("fail with the kind of the cluster's answer, in the surface's words", async () => {
    const { runtime } = runtimeWith([
      TOPOLOGY,
      { route: TASKS, answer: problem(403, "FORBIDDEN", "Unauthorized to perform operation") },
    ])

    await expect(runtime.countOpenTasks({})).rejects.toMatchObject({
      name: "RuntimeError",
      failure: "forbidden",
    })
    await expect(runtime.searchOpenTasks({}, { limit: 10 })).rejects.toMatchObject({
      failure: "forbidden",
    })
  })
})
