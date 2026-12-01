import {
  BpmnProcessId,
  TenantId,
  type IncidentFilter,
  type InstanceFilter,
  type ProcessRuntime,
} from "@miragon/pulse-engine-core"
import { FakeEngine, FakeWorld, WORLD_TENANT } from "@miragon/pulse-engine-core/testing"
import { describe, expect, test } from "vitest"
import {
  IncidentList,
  InstanceList,
  InstanceQuery,
  ScreenJson,
  type ProcessInTenant,
} from "../../src/builder/index.js"

const AS_OF = new Date("2026-12-01T09:00:00.000Z")
const LABEL = BpmnProcessId("pulse-label")
const SOUTH: ProcessInTenant = { bpmnProcessId: LABEL, tenantId: TenantId(WORLD_TENANT.south) }
const NONE: ProcessInTenant = { bpmnProcessId: LABEL, tenantId: null }

function engineWithTenants() {
  const { state, world, tenantWorld } = FakeWorld.seedWithTenants()
  return { runtime: new FakeEngine(state), world, tenantWorld }
}

function filtersOf(runtime: ProcessRuntime) {
  const instances: InstanceFilter[] = []
  const incidents: IncidentFilter[] = []
  const reads = {
    searchInstances: (filter: InstanceFilter, page: { limit: number }) => {
      instances.push(filter)
      return runtime.searchInstances(filter, page)
    },
    countInstances: (filter: InstanceFilter) => {
      instances.push(filter)
      return runtime.countInstances(filter)
    },
    searchIncidents: (filter: IncidentFilter, page: { limit: number }) => {
      incidents.push(filter)
      return runtime.searchIncidents(filter, page)
    },
    listDefinitions: () => runtime.listDefinitions(),
  }
  return { reads, instances, incidents }
}

describe("a process's lists across its versions in its tenant", () => {
  test("list the instances of every version of the process in its tenant, each naming its version", async () => {
    const { runtime, tenantWorld } = engineWithTenants()
    const { reads, instances } = filtersOf(runtime)

    const model = await InstanceList.readProcess(
      "tenants",
      { process: SOUTH, filter: { scope: "all" } },
      reads,
      () => AS_OF,
    )
    const form = ScreenJson.processInstanceList(model)

    expect(form.process).toStrictEqual({ bpmnProcessId: LABEL, tenantId: WORLD_TENANT.south })
    expect(form.rows.map(({ id, definition }) => [id, definition.version])).toStrictEqual([
      [tenantWorld.instanceIds["LBL-S-1"], 1],
      [tenantWorld.instanceIds["LBL-S-2"], 2],
    ])
    expect(form.counts).toStrictEqual({ running: 2, withIncident: 2, ended: 0, all: 2 })
    expect(instances.every(({ bpmnProcessId }) => bpmnProcessId === LABEL)).toBe(true)
    expect(new Set(instances.map(({ tenantId }) => tenantId))).toStrictEqual(
      new Set([WORLD_TENANT.south]),
    )
  })

  test("list the process of no tenant as its own, its form naming no tenant", async () => {
    const { runtime, world } = engineWithTenants()

    const model = await InstanceList.readProcess(
      "tenants",
      { process: NONE, filter: { scope: "withIncident" } },
      runtime,
      () => AS_OF,
    )
    const form = ScreenJson.processInstanceList(model)
    const label = await runtime.searchInstances(
      { definitionId: world.definitionIds["label@1"] },
      { limit: 5 },
    )

    expect(form.process).toStrictEqual({ bpmnProcessId: LABEL })
    expect(form.rows.map(({ id }) => id)).toStrictEqual(label.items.map(({ id }) => id))
  })

  test("list the open incidents of the process in its tenant, without the engine's processes", async () => {
    const { runtime, tenantWorld } = engineWithTenants()
    const { reads, incidents } = filtersOf(runtime)

    const form = ScreenJson.incidentList(
      await IncidentList.read("tenants", { process: SOUTH }, reads, () => AS_OF),
    )

    expect(incidents).toStrictEqual([{ bpmnProcessId: LABEL, tenantId: WORLD_TENANT.south }])
    expect(form.process).toStrictEqual({ bpmnProcessId: LABEL, tenantId: WORLD_TENANT.south })
    expect(form).not.toHaveProperty("definitionId")
    expect(form.processes).toBeNull()
    expect(form.totals).toBeNull()
    expect(form.rows.map(({ instanceId }) => instanceId).sort()).toStrictEqual(
      [tenantWorld.instanceIds["LBL-S-1"], tenantWorld.instanceIds["LBL-S-2"]].sort(),
    )
  })

  test("ask a version by its id alone and the whole engine by nothing, as before", () => {
    const version = FakeWorld.seed().world.definitionIds["order@1"]

    expect(InstanceQuery.of(version, { scope: "running" })).toStrictEqual({
      definitionId: version,
      lifecycle: "running",
    })
    expect(InstanceQuery.of(undefined, { scope: "all" })).toStrictEqual({})
    expect(InstanceQuery.of(NONE, { scope: "ended" })).toStrictEqual({
      bpmnProcessId: LABEL,
      tenantId: null,
      lifecycle: "ended",
    })
  })
})
