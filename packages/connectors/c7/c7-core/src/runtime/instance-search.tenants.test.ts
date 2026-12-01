import { BpmnProcessId, TenantId } from "@miragon/pulse-engine-core"
import { describe, expect, it } from "vitest"
import { type FakeCall, fakePort, type Route } from "../testing/fake-port.js"
import { historicQueryOf } from "./instance-query.js"
import { InstanceSearch } from "./instance-search.js"

const LABEL = BpmnProcessId("label")
const SOUTH = TenantId("south")

function searchOver(routes: Readonly<Record<string, Route>>) {
  const port = fakePort(routes)
  return { port, search: new InstanceSearch(port) }
}

function bodyOf(call: FakeCall | undefined): string {
  return JSON.stringify(call?.input.body)
}

describe("historicQueryOf with a tenant", () => {
  it("asks the history for one tenant's runs by tenantIdIn, after every other filter", () => {
    expect(
      JSON.stringify(
        historicQueryOf({ bpmnProcessId: LABEL, lifecycle: "running", tenantId: SOUTH }),
      ),
    ).toBe('{"processDefinitionKey":"label","unfinished":true,"tenantIdIn":["south"]}')
  })

  it("asks for the runs of no tenant by withoutTenantId, never by an empty tenantIdIn", () => {
    expect(historicQueryOf({ bpmnProcessId: LABEL, tenantId: null })).toStrictEqual({
      processDefinitionKey: "label",
      withoutTenantId: true,
    })
  })

  it("sends neither where the filter names no tenant", () => {
    expect(historicQueryOf({ bpmnProcessId: LABEL })).toStrictEqual({
      processDefinitionKey: "label",
    })
  })
})

describe("InstanceSearch with a tenant", () => {
  it("counts a tenant's instances with an incident by the runtime's count of the process in that tenant", async () => {
    const { port, search } = searchOver({ getProcessInstancesCount: () => ({ count: 2 }) })

    expect(
      await search.count({
        bpmnProcessId: LABEL,
        lifecycle: "running",
        withIncident: true,
        tenantId: SOUTH,
      }),
    ).toStrictEqual({ count: 2 })
    expect(port.calls[0]?.input.query).toStrictEqual({
      withIncident: "true",
      tenantIdIn: "south",
      processDefinitionKey: "label",
    })
  })

  it("lists the instances with an incident of no tenant from the runtime's listing of those of none", async () => {
    const { port, search } = searchOver({
      getProcessInstances: () => [{ id: "p1", definitionId: "label:1:a" }],
      queryHistoricProcessInstances: () => [],
      getProcessDefinitions: () => [],
    })

    await search.search(
      { bpmnProcessId: LABEL, lifecycle: "running", withIncident: true, tenantId: null },
      { limit: 2 },
    )

    expect(port.calls[0]?.input.query).toMatchObject({
      withIncident: "true",
      withoutTenantId: "true",
      processDefinitionKey: "label",
    })
    expect(bodyOf(port.calls[1])).toBe(
      '{"processDefinitionKey":"label","processInstanceIds":["p1"],"unfinished":true,"withoutTenantId":true,"sorting":[{"sortBy":"startTime","sortOrder":"desc"},{"sortBy":"instanceId","sortOrder":"asc"}]}',
    )
  })
})
