import { describe, expect, test } from "vitest"
import type { IncidentFilter, InstanceFilter, ProcessRuntime } from "../src/index.js"
import {
  ConformanceKit,
  FakeEngine,
  FakeWorld,
  PatchedRuntime,
  TENANT_CASE,
  type TenantCaseName,
  type TenantHarness,
} from "../src/testing/index.js"
import { INSTANCE_BOUNDS, RAISE_BOUNDS, hasAny } from "./support/window-filters.js"

type Sabotage = (runtime: ProcessRuntime) => Partial<ProcessRuntime>

type Filter = InstanceFilter | IncidentFilter

type AnyFilter = InstanceFilter & IncidentFilter

type Rewrite = <Each extends Filter>(filter: Each) => Each

const BOTH = [TENANT_CASE.tenantInstances, TENANT_CASE.tenantIncidents]

function harnessWith(sabotage: Sabotage): TenantHarness {
  const { state, world, tenantWorld } = FakeWorld.seedWithTenants()
  const runtime = new FakeEngine(state)
  return { runtime: new PatchedRuntime(runtime, sabotage(runtime)), world, tenantWorld }
}

async function failingCases(harness: TenantHarness): Promise<TenantCaseName[]> {
  const failing: TenantCaseName[] = []
  for (const law of ConformanceKit.tenantLaws()) {
    await law.run(harness).catch(() => failing.push(law.name as TenantCaseName))
  }
  return failing.sort()
}

function spanning(when: (filter: AnyFilter) => boolean): Rewrite {
  return (filter) => {
    if (!when(filter)) return filter
    const kept = Object.entries(filter).filter(([key]) => key !== "tenantId")
    return Object.fromEntries(kept) as typeof filter
  }
}

function instancesThrough(rewrite: Rewrite, counted = true): Sabotage {
  return (runtime) => ({
    searchInstances: (filter, page) => runtime.searchInstances(rewrite(filter), page),
    ...(counted ? { countInstances: (filter) => runtime.countInstances(rewrite(filter)) } : {}),
  })
}

function incidentsThrough(rewrite: Rewrite): Sabotage {
  return (runtime) => ({
    searchIncidents: (filter, page) => runtime.searchIncidents(rewrite(filter), page),
  })
}

function bothThrough(rewrite: Rewrite): Sabotage {
  return (runtime) => ({
    ...instancesThrough(rewrite)(runtime),
    ...incidentsThrough(rewrite)(runtime),
  })
}

const always = spanning(() => true)

const SABOTAGES: readonly (readonly [string, Sabotage, readonly TenantCaseName[]])[] = [
  ["the filters ignore the tenant", bothThrough(always), BOTH],
  [
    "the instance filter ignores the tenant",
    instancesThrough(always),
    [TENANT_CASE.tenantInstances],
  ],
  [
    "the incident filter ignores the tenant",
    incidentsThrough(always),
    [TENANT_CASE.tenantIncidents],
  ],
  [
    "a filter by a key spans the key's tenants",
    bothThrough(spanning((filter) => filter.bpmnProcessId !== undefined)),
    BOTH,
  ],
  [
    "a filter of no tenant reads every tenant",
    bothThrough(spanning((filter) => filter.tenantId === null)),
    BOTH,
  ],
  [
    "a filter by a version ignores the tenant",
    bothThrough(spanning((filter) => filter.definitionId !== undefined)),
    BOTH,
  ],
  [
    "a search with incident spans the tenants",
    instancesThrough(spanning((filter) => filter.withIncident === true)),
    [TENANT_CASE.tenantInstances],
  ],
  [
    "a search without an incident spans the tenants",
    instancesThrough(spanning((filter) => filter.withIncident === false)),
    [TENANT_CASE.tenantInstances],
  ],
  [
    "a filter of no tenant without a key reads every tenant",
    bothThrough(
      spanning((filter) => filter.tenantId === null && filter.bpmnProcessId === undefined),
    ),
    BOTH,
  ],
  [
    "a window drops the tenant of an instance search and count",
    instancesThrough(spanning((filter) => hasAny(filter, INSTANCE_BOUNDS))),
    [TENANT_CASE.tenantInstances],
  ],
  [
    "a window drops the tenant of an incident search",
    incidentsThrough(spanning((filter) => hasAny(filter, RAISE_BOUNDS))),
    [TENANT_CASE.tenantIncidents],
  ],
  [
    "a count ignores the tenant its search applies",
    (runtime) => ({ countInstances: (filter) => runtime.countInstances(always(filter)) }),
    [TENANT_CASE.tenantInstances],
  ],
  [
    "an instance's incidents ignore the tenant",
    incidentsThrough(spanning((filter) => filter.instanceId !== undefined)),
    [TENANT_CASE.tenantIncidents],
  ],
  [
    "a tenant's instances name no tenant",
    (runtime) => ({
      searchInstances: async (filter, page) => {
        const found = await runtime.searchInstances(filter, page)
        const items = found.items.map((item) => ({
          ...item,
          definition: { ...item.definition, tenantId: null },
        }))
        return { ...found, items }
      },
    }),
    [TENANT_CASE.tenantInstances],
  ],
]

describe("the tenant filter laws", () => {
  test("hold on the fake seeded with the world and its tenants' instances", async () => {
    const { state, world, tenantWorld } = FakeWorld.seedWithTenants()
    expect(await failingCases({ runtime: new FakeEngine(state), world, tenantWorld })).toEqual([])
  })

  test.each(SABOTAGES)("catch a runtime where %s", async (_flaw, sabotage, expected) => {
    expect(await failingCases(harnessWith(sabotage))).toEqual([...expected].sort())
  })

  test("need the world's run of the label without a tenant, else they hold nothing", async () => {
    const { state, world, tenantWorld } = FakeWorld.seedWithTenants()
    const label = world.definitionIds["label@1"]
    const instances = state.instances.filter(({ summary }) => summary.definition.id !== label)
    const incidents = state.incidents.filter(({ incident }) => incident.definition.id !== label)
    const runtime = new FakeEngine({ ...state, instances, incidents })

    expect(await failingCases({ runtime, world, tenantWorld })).toEqual(
      [...BOTH, TENANT_CASE.tenantJobs, TENANT_CASE.tenantTasks].sort(),
    )
  })
})
