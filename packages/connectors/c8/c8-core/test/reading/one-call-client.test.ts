import { describe, expect, test } from "vitest"
import { OneCallClient } from "../../src/reading/one-call-client.js"
import { FakeCamundaRest, page, type RestRoute } from "../support/fake-transport.js"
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

function clientWith(routes: readonly RestRoute[]) {
  const camunda = new FakeCamundaRest(routes)
  return { camunda, client: new OneCallClient(camunda) }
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
    ])
    const counts = () =>
      Promise.all([
        client.versionsOf("order"),
        client.processStatistics(),
        client.versionStatistics("order"),
        client.elementStatistics("100"),
        client.instances({ processDefinitionId: "order" }, { limit: 0 }),
        client.incidents({ processDefinitionKey: "100" }, { limit: 0 }),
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
    ])
  })

  test("reads a count of other arguments apart", async () => {
    const { camunda, client } = clientWith([VERSIONS, INCIDENTS])

    await client.versionsOf("order")
    await client.versionsOf("invoice")
    await client.incidents({ processDefinitionKey: "100" }, { limit: 0 })
    await client.incidents({ processDefinitionKey: "100", elementId: "charge" }, { limit: 0 })

    expect(camunda.bodiesOf("POST /process-definitions/search")).toMatchObject([
      { filter: { processDefinitionId: "order" } },
      { filter: { processDefinitionId: "invoice" } },
    ])
    expect(camunda.bodiesOf("POST /incidents/search")).toMatchObject([
      { filter: { processDefinitionKey: "100" } },
      { filter: { processDefinitionKey: "100", elementId: "charge" } },
    ])
  })

  test("reads each page of instances or incidents anew: only a count is shared", async () => {
    const { camunda, client } = clientWith([INSTANCES, INCIDENTS])

    await client.instances({}, { limit: 50 })
    await client.instances({}, { limit: 50 })
    await client.incidents({}, { limit: 50 })
    await client.incidents({}, { limit: 50 })

    expect(routesOf(camunda)).toEqual([
      "POST /process-instances/search",
      "POST /process-instances/search",
      "POST /incidents/search",
      "POST /incidents/search",
    ])
  })
})
