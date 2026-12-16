import { BpmnProcessId, RuntimeError, TenantId } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { C8Runtime } from "../../src/c8-runtime.js"
import type { CurrentCall } from "../../src/port/current-call.js"
import {
  FakeCamundaRest,
  page,
  problem,
  type RestRoute,
  searchOf,
  TOPOLOGY,
} from "../support/fake-transport.js"
import { definition } from "../support/rows.js"

const CALL = { call: "one" }
const IN_ONE_CALL: CurrentCall = () => CALL

const VERSIONS: RestRoute = {
  route: "POST /process-definitions/search",
  answer: page([
    definition("100", "order", 1),
    definition("200", "order", 2),
    definition("300", "order", 1, { tenantId: "north" }),
  ]),
}

const STATISTICS: RestRoute = {
  route: "POST /process-definitions/statistics/process-instances-by-version",
  answer: {
    items: [
      {
        processDefinitionKey: "100",
        activeInstancesWithoutIncidentCount: 2,
        activeInstancesWithIncidentCount: 1,
      },
      {
        processDefinitionKey: "300",
        activeInstancesWithoutIncidentCount: 0,
        activeInstancesWithIncidentCount: 4,
      },
    ],
  },
}

const INCIDENTS: RestRoute = {
  route: "POST /incidents/search",
  when: (body) => searchOf(body).filter.processDefinitionKey === "100",
  answer: page([], { totalItems: 3 }),
}

function runtimeWith(routes: readonly RestRoute[], currentCall?: CurrentCall) {
  const camunda = new FakeCamundaRest(routes)
  const runtime = C8Runtime.over(camunda, {
    wordsOf: () => ({ message: "failed" }),
    ...(currentCall === undefined ? {} : { currentCall }),
  })
  return { camunda, runtime }
}

const routesOf = (camunda: FakeCamundaRest) => camunda.requests.map(({ route }) => route)

describe("a key's versions with what each runs", () => {
  test("are the tenant's versions newest first with their running counts, and count no incident", async () => {
    const { camunda, runtime } = runtimeWith([TOPOLOGY, VERSIONS, STATISTICS])
    const order = BpmnProcessId("order")

    const runs = await runtime.listVersionRuns(order, null)

    expect(
      runs.map(({ definition: { id }, running, withIncident }) => [id, running, withIncident]),
    ).toEqual([
      ["200", 0, 0],
      ["100", 3, 1],
    ])
    expect(await runtime.listVersionRuns(order, TenantId("north"))).toMatchObject([
      { definition: { id: "300", tenantId: "north" }, running: 4, withIncident: 4 },
    ])
    expect(routesOf(camunda)).not.toContain("POST /incidents/search")
  })

  test("are what listVersions gives of each version, but its incidents", async () => {
    const { runtime } = runtimeWith([TOPOLOGY, VERSIONS, STATISTICS, INCIDENTS])
    const order = BpmnProcessId("order")

    const versions = await runtime.listVersions(order, null)

    expect(await runtime.listVersionRuns(order, null)).toStrictEqual(
      versions.map(({ definition, running, withIncident }) => ({
        definition,
        running,
        withIncident,
      })),
    )
    expect(versions.map(({ incidents }) => incidents)).toEqual([0, 3])
  })

  test("in one call share the versions search and the statistics with listVersions", async () => {
    const { camunda, runtime } = runtimeWith(
      [TOPOLOGY, VERSIONS, STATISTICS, INCIDENTS],
      IN_ONE_CALL,
    )
    const order = BpmnProcessId("order")

    await runtime.listVersionRuns(order, null)
    await runtime.listVersions(order, null)

    expect(routesOf(camunda)).toEqual([
      "GET /topology",
      "POST /process-definitions/search",
      "POST /process-definitions/statistics/process-instances-by-version",
      "POST /incidents/search",
    ])
  })

  test("fail as the contract's reads fail", async () => {
    const { runtime } = runtimeWith([
      TOPOLOGY,
      { route: VERSIONS.route, answer: problem(500, "INTERNAL", "restarting") },
      STATISTICS,
    ])

    await expect(runtime.listVersionRuns(BpmnProcessId("order"), null)).rejects.toBeInstanceOf(
      RuntimeError,
    )
  })
})
