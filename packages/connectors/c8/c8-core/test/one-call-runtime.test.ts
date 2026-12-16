import {
  BpmnProcessId,
  DefinitionId,
  type ProcessRuntime,
  TenantId,
} from "@miragon/pulse-engine-core"
import { afterEach, describe, expect, test, vi } from "vitest"
import { C8Runtime } from "../src/c8-runtime.js"
import type { CurrentCall } from "../src/port/current-call.js"
import {
  FakeCamundaRest,
  page,
  problem,
  type RestRoute,
  searchOf,
  TOPOLOGY,
} from "./support/fake-transport.js"
import { definition } from "./support/rows.js"

function routesOf(camunda: FakeCamundaRest): string[] {
  return camunda.requests.map((request) => request.route)
}

const CALL = { call: "one" }
const IN_ONE_CALL: CurrentCall = () => CALL

function runtimeWith(routes: readonly RestRoute[], currentCall?: CurrentCall) {
  const camunda = new FakeCamundaRest(routes)
  const wordsOf = () => ({ message: "failed" })
  const runtime: ProcessRuntime = C8Runtime.over(camunda, {
    wordsOf,
    ...(currentCall === undefined ? {} : { currentCall }),
  })
  return { camunda, runtime }
}

const ORDER_VERSIONS: readonly RestRoute[] = [
  TOPOLOGY,
  { route: "POST /process-definitions/search", answer: page([definition("100", "order", 1)]) },
  {
    route: "POST /process-definitions/statistics/process-instances-by-version",
    answer: {
      items: [
        {
          processDefinitionId: "order",
          processDefinitionKey: "100",
          processDefinitionVersion: 1,
          activeInstancesWithoutIncidentCount: 1,
          activeInstancesWithIncidentCount: 1,
        },
      ],
    },
  },
  {
    route: "POST /incidents/search",
    when: (body) => searchOf(body).filter.processDefinitionKey === "100",
    answer: page([], { totalItems: 1 }),
  },
]

describe("a runtime", () => {
  test("for one call reads a process's versions and their counts once for every read", async () => {
    const { camunda, runtime } = runtimeWith(ORDER_VERSIONS, IN_ONE_CALL)
    const order = BpmnProcessId("order")

    const [first, second] = await Promise.all([
      runtime.listVersions(order, null),
      runtime.listVersions(order, TenantId("eu")),
    ])
    expect(await runtime.listVersions(order, null)).toEqual(first)

    expect(first).toMatchObject([{ running: 2, withIncident: 1, incidents: 1 }])
    expect(second).toEqual([])
    expect(routesOf(camunda)).toEqual([
      "GET /topology",
      "POST /process-definitions/search",
      "POST /process-definitions/statistics/process-instances-by-version",
      "POST /incidents/search",
    ])
  })

  test("that lives longer, built without a call, reads every count anew", async () => {
    const { camunda, runtime } = runtimeWith(ORDER_VERSIONS)

    await runtime.listVersions(BpmnProcessId("order"), null)
    await runtime.listVersions(BpmnProcessId("order"), null)

    expect(routesOf(camunda).filter((route) => route !== "GET /topology")).toHaveLength(6)
  })

  test("held past the call it was built in, reads a process's versions anew after a deployment", async () => {
    let deployed = false
    let current: object | undefined = CALL
    const { runtime } = runtimeWith(
      [
        TOPOLOGY,
        {
          route: "POST /process-definitions/search",
          answer: () => page(deployed ? [definition("100", "order", 1)] : []),
        },
        ...ORDER_VERSIONS.slice(2),
      ],
      () => current,
    )
    const order = BpmnProcessId("order")

    expect(await runtime.listVersions(order, null)).toEqual([])
    deployed = true
    expect(await runtime.listVersions(order, null)).toEqual([])
    current = { call: "next" }
    expect(await runtime.listVersions(order, null)).toMatchObject([
      { running: 2, withIncident: 1, incidents: 1 },
    ])
  })

  test("for one call reads a count again where its read failed, sharing only an answer", async () => {
    let asked = 0
    const { camunda, runtime } = runtimeWith(
      [
        TOPOLOGY,
        {
          route: "POST /process-definitions/100/statistics/element-instances",
          answer: () =>
            (asked += 1) === 1 ? problem(500, "INTERNAL", "restarting") : { items: [] },
        },
      ],
      IN_ONE_CALL,
    )
    const latest = DefinitionId("100")

    const [failed, waited] = await Promise.allSettled([
      runtime.getElementStatistics(latest),
      runtime.getElementStatistics(latest),
    ])

    expect(failed.status).toBe("rejected")
    expect(waited).toEqual({ status: "fulfilled", value: [] })
    expect(await runtime.getElementStatistics(latest)).toEqual([])
    expect(routesOf(camunda)).toEqual([
      "GET /topology",
      "POST /process-definitions/100/statistics/element-instances",
      "POST /process-definitions/100/statistics/element-instances",
    ])
  })
})

const TASK_COUNTS: readonly RestRoute[] = [
  TOPOLOGY,
  { route: "POST /user-tasks/search", answer: page([], { totalItems: 2 }) },
  { route: "POST /jobs/search", answer: page([], { totalItems: 1 }) },
]

describe("a runtime's counts of jobs and open user tasks", () => {
  test("for one call send the job-worker tasks' count once for a count and its first page", async () => {
    const { camunda, runtime } = runtimeWith(TASK_COUNTS, IN_ONE_CALL)
    const order = { bpmnProcessId: BpmnProcessId("order") }

    expect(await runtime.countOpenTasks(order)).toStrictEqual({ count: 3 })
    expect(await runtime.searchOpenTasks(order, { limit: 1 })).toStrictEqual({
      items: [],
      part: true,
    })
    expect(await runtime.countOpenTasks(order)).toStrictEqual({ count: 3 })
    expect(await runtime.countJobs({ ...order, withoutRetries: true })).toStrictEqual({ count: 1 })
    expect(await runtime.countJobs({ ...order, withoutRetries: true })).toStrictEqual({ count: 1 })

    expect(routesOf(camunda)).toEqual([
      "GET /topology",
      "POST /user-tasks/search",
      "POST /jobs/search",
      "POST /user-tasks/search",
      "POST /jobs/search",
    ])
  })

  test("without a call send each count anew", async () => {
    const { camunda, runtime } = runtimeWith(TASK_COUNTS)
    const order = { bpmnProcessId: BpmnProcessId("order") }

    await runtime.countOpenTasks(order)
    await runtime.searchOpenTasks(order, { limit: 1 })
    await runtime.countJobs({ ...order, withoutRetries: true })
    await runtime.countJobs({ ...order, withoutRetries: true })

    expect(routesOf(camunda).filter((route) => route === "POST /jobs/search")).toHaveLength(4)
    expect(routesOf(camunda).filter((route) => route === "POST /user-tasks/search")).toHaveLength(2)
  })
})

describe("a part of a runtime for one call", () => {
  const wordsOf = () => ({ message: "failed" })

  afterEach(() => {
    vi.useRealTimers()
  })

  test("names when the oldest count it took from another part was sent", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: 1000 })
    const camunda = new FakeCamundaRest(ORDER_VERSIONS)
    const call = C8Runtime.over(camunda, { wordsOf, currentCall: IN_ONE_CALL })
    const [screen, counts] = [call.part(), call.part()]
    const order = BpmnProcessId("order")

    const read = await screen.listVersions(order, null)
    vi.setSystemTime(5000)

    expect(await counts.listVersions(order, null)).toEqual(read)
    expect(routesOf(camunda)).toHaveLength(4)
    expect(counts.sharedSince()).toBe(1000)
    expect(screen.sharedSince()).toBe(Infinity)
    expect(C8Runtime.over(camunda, { wordsOf }).part().sharedSince()).toBe(Infinity)
  })
})
