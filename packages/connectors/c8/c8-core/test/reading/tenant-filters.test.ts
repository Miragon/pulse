import { BpmnProcessId, TenantId } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { DefinitionRefsCache } from "../../src/reading/definition-refs-cache.js"
import { IncidentSearch } from "../../src/reading/incident-search.js"
import { InstanceSearch } from "../../src/reading/instance-search.js"
import { clientWith, page, type RestRoute } from "../support/fake-transport.js"

const LABEL = BpmnProcessId("label")
const NORTH = TenantId("north")
const INSTANCES = "POST /process-instances/search"
const INCIDENTS = "POST /incidents/search"
const STATISTICS = "POST /process-definitions/statistics/process-instances"
const BY_VERSIONS = "POST /process-definitions/statistics/process-instances-by-version"
const CAPPED = page([], { totalItems: 10000, hasMoreTotalItems: true })

function statistics(processDefinitionId: string, tenantId: string, running: number) {
  return {
    processDefinitionId,
    tenantId,
    activeInstancesWithoutIncidentCount: running,
    activeInstancesWithIncidentCount: 1,
  }
}

const PER_TENANT: RestRoute = {
  route: STATISTICS,
  answer: page([
    statistics("label", "north", 10000),
    statistics("label", "south", 20000),
    statistics("label", "<default>", 30000),
    statistics("order", "north", 40000),
  ]),
}

function instancesWith(routes: readonly RestRoute[]) {
  const { camunda, client } = clientWith(routes)
  return { camunda, instances: new InstanceSearch(client, new DefinitionRefsCache(client)) }
}

describe("the instance search of a tenant", () => {
  test.each([
    [NORTH, "north"],
    [null, "<default>"],
  ] as const)("asks for the runs of %s by the cluster's tenant id %s", async (tenantId, sent) => {
    const { camunda, instances } = instancesWith([{ route: INSTANCES, answer: page([]) }])

    await instances.search({ bpmnProcessId: LABEL, tenantId }, { limit: 2 })

    expect(JSON.stringify(camunda.bodiesOf(INSTANCES)[0])).toContain(
      `"filter":{"processDefinitionId":"label","tenantId":"${sent}"}`,
    )
  })

  test("sends no tenant where the filter names none", async () => {
    const { camunda, instances } = instancesWith([{ route: INSTANCES, answer: page([]) }])

    await instances.search({ bpmnProcessId: LABEL }, { limit: 2 })

    expect(JSON.stringify(camunda.bodiesOf(INSTANCES)[0])).toContain(
      '"filter":{"processDefinitionId":"label"}',
    )
  })

  test("counts a process's running instances past the cap from its tenant's statistics alone", async () => {
    const { camunda, instances } = instancesWith([{ route: INSTANCES, answer: CAPPED }, PER_TENANT])

    expect(
      await instances.count({ bpmnProcessId: LABEL, tenantId: NORTH, lifecycle: "running" }),
    ).toStrictEqual({ count: 10001 })
    expect(
      await instances.count({ bpmnProcessId: LABEL, tenantId: null, lifecycle: "running" }),
    ).toStrictEqual({ count: 30001 })
    expect(camunda.requests.map(({ route }) => route)).not.toContain(BY_VERSIONS)
  })

  test("counts a tenant's running instances past the cap over its processes", async () => {
    const { instances } = instancesWith([{ route: INSTANCES, answer: CAPPED }, PER_TENANT])

    expect(await instances.count({ tenantId: NORTH, lifecycle: "running" })).toStrictEqual({
      count: 50002,
    })
  })
})

describe("the incident search of a tenant", () => {
  test.each([
    [NORTH, "north"],
    [null, "<default>"],
  ] as const)(
    "asks for the open incidents of %s by the cluster's tenant id %s",
    async (tenantId, sent) => {
      const { camunda, client } = clientWith([{ route: INCIDENTS, answer: page([]) }])
      const incidents = new IncidentSearch(client, new DefinitionRefsCache(client))

      await incidents.search({ bpmnProcessId: LABEL, tenantId }, { limit: 50 })

      expect(camunda.bodiesOf(INCIDENTS)[0]).toMatchObject({
        filter: { processDefinitionId: "label", tenantId: sent, state: "ACTIVE" },
      })
    },
  )
})
