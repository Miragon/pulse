import { IncidentId } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { DefinitionRefsCache } from "../../src/reading/definition-refs-cache.js"
import { IncidentSearch } from "../../src/reading/incident-search.js"
import { clientWith, page, problem, type RestRoute } from "../support/fake-transport.js"
import { definition, incident } from "../support/rows.js"

const WORKER_ERROR = [
  "java.lang.IllegalStateException: the worker failed",
  "\tat io.miragon.shop.Worker.handle(Worker.java:42)",
  "Caused by: java.net.ConnectException: the card gateway is unreachable",
  "\tat io.miragon.shop.Gateway.connect(Gateway.java:7)",
].join("\n")

const RECORDED_AFTER_ITS_RESOLUTION_ON_2026_12_01 = {
  "8.9.28": {
    processDefinitionId: "pulse-order",
    errorType: "JOB_NO_RETRIES",
    errorMessage: WORKER_ERROR,
    elementId: "Activity_ChargePayment",
    creationTime: "2026-12-01T11:30:02.516Z",
    state: "RESOLVED",
    tenantId: "<default>",
    incidentKey: "2251799813685520",
    processDefinitionKey: "2251799813685318",
    processInstanceKey: "2251799813685337",
    rootProcessInstanceKey: "2251799813685337",
    elementInstanceKey: "2251799813685347",
    jobKey: "2251799813685348",
  },
  "8.10.9": {
    processDefinitionId: "pulse-order",
    errorType: "JOB_NO_RETRIES",
    errorMessage: WORKER_ERROR,
    elementId: "Activity_ChargePayment",
    creationTime: "2026-12-01T11:30:25.445Z",
    state: "RESOLVED",
    tenantId: "<default>",
    incidentKey: "2251799813685526",
    processDefinitionKey: "2251799813685324",
    processInstanceKey: "2251799813685343",
    rootProcessInstanceKey: "2251799813685343",
    elementInstanceKey: "2251799813685353",
    jobKey: "2251799813685354",
  },
} as const

function searchWith(routes: readonly RestRoute[]) {
  const { camunda, client } = clientWith(routes)
  const routesOf = () => camunda.requests.map((request) => request.route)
  return { routesOf, incidents: new IncidentSearch(client, new DefinitionRefsCache(client)) }
}

describe("an incident by its key", () => {
  test("is the one the search lists while it is open", async () => {
    const { incidents } = searchWith([
      { route: "POST /incidents/search", answer: page([incident("7")]) },
      { route: "GET /incidents/7", answer: incident("7") },
      { route: "GET /process-definitions/100", answer: definition("100", "order", 4) },
    ])

    const [listed] = (await incidents.search({}, { limit: 10 })).items
    const found = await incidents.get(IncidentId("7"))

    expect(listed).toBeDefined()
    expect(found).toEqual(listed)
  })

  test.each(Object.entries(RECORDED_AFTER_ITS_RESOLUTION_ON_2026_12_01))(
    "is undefined once resolved, as camunda/camunda:%s on H2 answered it after c8:up, reading no version",
    async (_version, answer) => {
      const key = answer.incidentKey
      const { incidents, routesOf } = searchWith([{ route: `GET /incidents/${key}`, answer }])

      expect(await incidents.get(IncidentId(key))).toBeUndefined()
      expect(routesOf()).toEqual([`GET /incidents/${key}`])
    },
  )

  test.each(["MIGRATED", "PENDING", "UNKNOWN", "active"])(
    "is undefined in the state %s, which is no open incident",
    async (state) => {
      const { incidents } = searchWith([
        { route: "GET /incidents/7", answer: incident("7", { state }) },
      ])

      expect(await incidents.get(IncidentId("7"))).toBeUndefined()
    },
  )

  test("is undefined where the cluster knows no such incident or no longer its version", async () => {
    const missing = problem(404, "NOT_FOUND", "Incident with key '8' not found")
    const { incidents } = searchWith([
      { route: "GET /incidents/8", answer: missing },
      { route: "GET /incidents/7", answer: incident("7") },
      { route: "GET /process-definitions/100", answer: problem(404, "NOT_FOUND", "gone") },
    ])

    expect(await incidents.get(IncidentId("8"))).toBeUndefined()
    expect(await incidents.get(IncidentId("7"))).toBeUndefined()
  })

  test("asks nothing for an id that is no key", async () => {
    const { incidents, routesOf } = searchWith([])

    expect(await incidents.get(IncidentId("order:1"))).toBeUndefined()
    expect(await incidents.get(IncidentId("abc"))).toBeUndefined()
    expect(routesOf()).toEqual([])
  })

  test("fails where the cluster fails to answer", async () => {
    const { incidents } = searchWith([
      { route: "GET /incidents/7", answer: problem(500, "Internal Server Error", "down") },
    ])

    await expect(incidents.get(IncidentId("7"))).rejects.toThrow()
  })
})
