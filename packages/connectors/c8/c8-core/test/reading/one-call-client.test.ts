import { describe, expect, test } from "vitest"
import { OneCallClient } from "../../src/reading/one-call-client.js"
import { FakeCamundaRest, page, problem, type RestRoute } from "../support/fake-transport.js"
import { incident, instance } from "../support/rows.js"

const VERSIONS = { route: "POST /process-definitions/search", answer: page([]) }
const PROCESSES = {
  route: "POST /process-definitions/statistics/process-instances",
  answer: { items: [] },
}
const BY_VERSION = {
  route: "POST /process-definitions/statistics/process-instances-by-version",
  answer: { items: [] },
}
const ELEMENTS = {
  route: "POST /process-definitions/100/statistics/element-instances",
  answer: { items: [] },
}
const INSTANCES = { route: "POST /process-instances/search", answer: page([instance("7")]) }
const INCIDENTS = { route: "POST /incidents/search", answer: page([incident("9")]) }
const JOBS = { route: "POST /jobs/search", answer: page([], { totalItems: 3 }) }
const TASKS = { route: "POST /user-tasks/search", answer: page([], { totalItems: 2 }) }

const CALL = { call: "one" }
const IN_ONE_CALL = () => CALL

function clientWith(routes: readonly RestRoute[]) {
  const camunda = new FakeCamundaRest(routes)
  return { camunda, client: new OneCallClient(camunda, IN_ONE_CALL) }
}

function routesOf(camunda: FakeCamundaRest): string[] {
  return camunda.requests.map((request) => request.route)
}

describe("the client of one call", () => {
  test("reads each count once for every read that asks for it, at once and after", async () => {
    const { camunda, client } = clientWith([
      VERSIONS,
      PROCESSES,
      BY_VERSION,
      ELEMENTS,
      INSTANCES,
      INCIDENTS,
      JOBS,
      TASKS,
    ])
    const counts = () =>
      Promise.all([
        client.versionsOf("order"),
        client.processStatistics(),
        client.versionStatistics("order"),
        client.elementStatistics("100"),
        client.instances({ processDefinitionId: "order" }, { limit: 0 }),
        client.incidents({ processDefinitionKey: "100" }, { limit: 0 }),
        client.jobs(
          { processDefinitionId: "order", type: "io.camunda.zeebe:userTask" },
          { limit: 0 },
        ),
        client.openTasks({ processDefinitionId: "order" }, { limit: 0 }),
      ])

    const [first, second] = await Promise.all([counts(), counts()])
    expect(second).toEqual(first)
    expect(await counts()).toEqual(first)

    expect(routesOf(camunda)).toEqual([
      "POST /process-definitions/search",
      "POST /process-definitions/statistics/process-instances",
      "POST /process-definitions/statistics/process-instances-by-version",
      "POST /process-definitions/100/statistics/element-instances",
      "POST /process-instances/search",
      "POST /incidents/search",
      "POST /jobs/search",
      "POST /user-tasks/search",
    ])
  })

  test("reads a count of other arguments apart", async () => {
    const { camunda, client } = clientWith([VERSIONS, INCIDENTS, JOBS, TASKS])

    await client.versionsOf("order")
    await client.versionsOf("invoice")
    await client.incidents({ processDefinitionKey: "100" }, { limit: 0 })
    await client.incidents({ processDefinitionKey: "100", elementId: "charge" }, { limit: 0 })
    await client.jobs({ processDefinitionKey: "100" }, { limit: 0 })
    await client.jobs({ processDefinitionKey: "100", retries: { $lte: 0 } }, { limit: 0 })
    await client.openTasks({ processDefinitionKey: "100" }, { limit: 0 })
    await client.openTasks({ processDefinitionKey: "100", elementId: "review" }, { limit: 0 })

    expect(camunda.bodiesOf("POST /process-definitions/search")).toMatchObject([
      { filter: { processDefinitionId: "order" } },
      { filter: { processDefinitionId: "invoice" } },
    ])
    expect(camunda.bodiesOf("POST /incidents/search")).toMatchObject([
      { filter: { processDefinitionKey: "100" } },
      { filter: { processDefinitionKey: "100", elementId: "charge" } },
    ])
    expect(camunda.bodiesOf("POST /jobs/search")).toMatchObject([
      { filter: { processDefinitionKey: "100" } },
      { filter: { processDefinitionKey: "100", retries: { $lte: 0 } } },
    ])
    expect(camunda.bodiesOf("POST /user-tasks/search")).toMatchObject([
      { filter: { processDefinitionKey: "100" } },
      { filter: { processDefinitionKey: "100", elementId: "review" } },
    ])
  })

  test("reads each page of instances, incidents, jobs or tasks anew: only a count is shared", async () => {
    const { camunda, client } = clientWith([INSTANCES, INCIDENTS, JOBS, TASKS])

    await client.instances({}, { limit: 50 })
    await client.instances({}, { limit: 50 })
    await client.incidents({}, { limit: 50 })
    await client.incidents({}, { limit: 50 })
    await client.jobs({}, { limit: 1 })
    await client.jobs({}, { limit: 1 })
    await client.openTasks({}, { limit: 1 })
    await client.openTasks({}, { limit: 1 })

    expect(routesOf(camunda)).toEqual([
      "POST /process-instances/search",
      "POST /process-instances/search",
      "POST /incidents/search",
      "POST /incidents/search",
      "POST /jobs/search",
      "POST /jobs/search",
      "POST /user-tasks/search",
      "POST /user-tasks/search",
    ])
  })
})

describe("the parts of one call's client", () => {
  test("share each count, and name when the oldest count another part sent was sent", async () => {
    let clock = 1000
    const camunda = new FakeCamundaRest([PROCESSES, BY_VERSION, ELEMENTS])
    const call = new OneCallClient(camunda, IN_ONE_CALL, () => clock)
    const [first, second] = [call.part(), call.part()]

    await first.processStatistics()
    clock = 1500
    await first.versionStatistics("order")
    clock = 2000
    await second.elementStatistics("100")
    await second.processStatistics()
    await second.versionStatistics("order")
    await first.elementStatistics("100")

    expect(routesOf(camunda)).toEqual([PROCESSES.route, BY_VERSION.route, ELEMENTS.route])
    expect(call.sharedSince()).toBe(Infinity)
    expect(second.sharedSince()).toBe(1000)
    expect(first.sharedSince()).toBe(2000)
  })

  test("name nothing for a part that read a count itself, another part's read failing", async () => {
    let asked = 0
    const camunda = new FakeCamundaRest([
      {
        route: PROCESSES.route,
        answer: () => ((asked += 1) === 1 ? problem(500, "INTERNAL", "restarting") : { items: [] }),
      },
    ])
    const call = new OneCallClient(camunda, IN_ONE_CALL)
    const [first, second] = [call.part(), call.part()]

    const [failed, read] = await Promise.allSettled([
      first.processStatistics(),
      second.processStatistics(),
    ])

    expect([failed.status, read.status]).toEqual(["rejected", "fulfilled"])
    expect(routesOf(camunda)).toEqual([PROCESSES.route, PROCESSES.route])
    expect(second.sharedSince()).toBe(Infinity)
  })
})
