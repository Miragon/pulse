import { InstanceId } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import type { C8WordsOf } from "../src/c8-failures.js"
import { C8Runtime } from "../src/c8-runtime.js"
import { FakeCamundaRest, problem, type RestRoute, TOPOLOGY } from "./support/fake-transport.js"
import { jobRow, jobSearchOver } from "./support/job-cluster.js"
import { definition } from "./support/rows.js"

const JOBS = "POST /jobs/search"
const IN_ITS_OWN_WORDS: C8WordsOf = (error, kind) => ({ message: `${kind}: ${String(error)}` })

function runtimeWith(routes: readonly RestRoute[]) {
  const camunda = new FakeCamundaRest(routes)
  return { camunda, runtime: C8Runtime.over(camunda, { wordsOf: IN_ITS_OWN_WORDS }) }
}

describe("the jobs of the C8 runtime", () => {
  test("are searched and counted after the version floor, read once", async () => {
    const { camunda, runtime } = runtimeWith([
      TOPOLOGY,
      { route: JOBS, answer: jobSearchOver([jobRow("7", { state: "FAILED", retries: 0 })]) },
      { route: "GET /process-definitions/100", answer: definition("100", "order", 1) },
    ])

    const found = await runtime.searchJobs({ withoutRetries: true }, { limit: 10 })

    expect(found.items.map(({ id, retriesLeft }) => [id, retriesLeft])).toEqual([["7", 0]])
    expect(await runtime.countJobs({ withoutRetries: true })).toStrictEqual({ count: 1 })
    expect(camunda.requests.map(({ route }) => route)).toEqual([
      "GET /topology",
      JOBS,
      "GET /process-definitions/100",
      JOBS,
    ])
  })

  test("fail with the kind of the cluster's answer, in the surface's words", async () => {
    const { runtime } = runtimeWith([
      TOPOLOGY,
      { route: JOBS, answer: problem(400, "INVALID_ARGUMENT", "filter.retries cannot be parsed") },
    ])

    await expect(runtime.countJobs({ withoutRetries: true })).rejects.toMatchObject({
      name: "RuntimeError",
      failure: "engineFailure",
      message: "engineFailure: FailedRequest: the transport failed: answered",
    })
    await expect(
      runtime.searchJobs({ instanceId: InstanceId("200") }, { limit: 10 }),
    ).rejects.toMatchObject({ failure: "engineFailure" })
  })
})
