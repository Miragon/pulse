/**
 * A case of the engine contract that c7-runtime.engine.test.ts runs on its seeded engine (F17), on
 * what it deploys itself and removes again, so the world, its other cases and the recorded board
 * stay as they are: the kit's tenant world beside the read world (pulse-label in tenant pulse-north
 * once and in pulse-south twice, pulse-dispatch and pulse-claim in pulse-north), for the laws with
 * its instances, one failing label in pulse-north and one on each version in pulse-south and a
 * claim waiting at its check in pulse-north, which go with their deployments (`cascade`). The
 * kit's tenant laws hold over the MCP server's SDK wire, and the web app's process screen feed,
 * whose form `engine_get_screen` hands on, reads a key's versions in its tenant alone, a version
 * by its number among them, and links a call to the called process of its caller's tenant. A key
 * deployed in tenants alone (the label's diagram under a key of its own, in pulse-south, then in
 * pulse-north) opens by its key alone, in the first of its tenants by id (engine-core's
 * `ProcessTenants`), which the screen names.
 */

import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import {
  C7_BOARD_ENGINE,
  removeC7Deployments,
  seedC7TenantWorld,
  type C7SeedEngine,
} from "@miragon/pulse-c7-core/testing"
import {
  DefinitionId,
  InstanceId,
  type DefinitionId as Id,
  type InstanceId as RunId,
} from "@miragon/pulse-engine-core"
import {
  ConformanceKit,
  WORLD_PROCESS,
  WORLD_TENANT,
  WORLD_TENANT_DEPLOYMENTS,
  WORLD_TENANT_INSTANCES,
  WORLD_TENANT_WAITING,
  type TenantDeploymentAlias,
  type TenantInstanceAlias,
} from "@miragon/pulse-engine-core/testing"
import { expect } from "vitest"
import { buildProcessScreenData } from "../../data/screens/process-screen-data.js"
import { cockpitBeforeTenants, cockpitPerTenant } from "./cockpit-tenants.test-support.js"
import type { ContractSuite } from "./contract-cases.test-support.js"

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** A world diagram, read from c7-core's world/ in the repository. */
function worldDiagram(process: string): string {
  const file = new URL(`../../../../../c7/c7-core/world/${process}.bpmn`, import.meta.url)
  return readFileSync(fileURLToPath(file), "utf8")
}

/** The key deployed in tenants alone: the label's diagram under a key of its own. */
const TENANTS_ONLY = "pulse-tenants-only"

/** Deploys the key of `TENANTS_ONLY` in pulse-south, then in pulse-north; answers the deployments. */
async function deployTenantsOnly(engine: C7SeedEngine): Promise<readonly string[]> {
  const diagram = worldDiagram("label").replaceAll(WORLD_PROCESS.label, TENANTS_ONLY)
  const tenants = [WORLD_TENANT.south, WORLD_TENANT.north]
  const deployments = tenants.map((tenantId) => ({
    alias: `${tenantId}/${TENANTS_ONLY}`,
    process: TENANTS_ONLY,
    tenantId,
  }))
  const seeded = await seedC7TenantWorld(engine, {
    deployments,
    diagrams: { [TENANTS_ONLY]: diagram },
  })
  return seeded.deploymentIds
}

/** The process screen feed of a key deployed in tenants alone, by its key alone: its first tenant's. */
async function opensByItsKeyAlone(suite: ContractSuite, engine: C7SeedEngine): Promise<void> {
  const deploymentIds = await deployTenantsOnly(engine)
  try {
    const resolved = suite.resolve(C7_BOARD_ENGINE.engine)
    const screen = await buildProcessScreenData(resolved, { process: TENANTS_ONLY })
    expect(screen.tenantId).toBe(WORLD_TENANT.north)
    expect(screen.selected).toMatchObject({ tenantId: WORLD_TENANT.north, version: 1 })
    expect(screen.versions).toHaveLength(1)
  } finally {
    await removeC7Deployments(engine, deploymentIds)
  }
}

/** The tenant world's deployments and the diagram of each of their processes. */
function tenantPlan() {
  const deployments = WORLD_TENANT_DEPLOYMENTS.map(({ alias, process, tenant }) => ({
    alias,
    process,
    tenantId: WORLD_TENANT[tenant],
  }))
  const diagrams = Object.fromEntries(
    deployments.map(({ process }) => [process, worldDiagram(process)]),
  )
  return { deployments, diagrams }
}

/** `ids` by alias, each branded by `brand`. */
function branded<Alias extends string, Branded>(
  ids: Readonly<Record<Alias, string>>,
  brand: (id: string) => Branded,
): Record<Alias, Branded> {
  const entries = Object.entries<string>(ids).map(([alias, id]) => [alias, brand(id)])
  return Object.fromEntries(entries) as Record<Alias, Branded>
}

/** Deploys the tenant world, its ids branded, and the ids of its deployments to remove. */
async function deployTenantWorld(engine: C7SeedEngine) {
  const seeded = await seedC7TenantWorld(engine, tenantPlan())
  const definitionIds: Record<TenantDeploymentAlias, Id> = branded(
    seeded.definitionIds,
    DefinitionId,
  )
  return { definitionIds, deploymentIds: seeded.deploymentIds }
}

/** The tenant world as `deployTenantWorld` deploys it, with its instances started on it. */
async function seedTenantWorldWithInstances(engine: C7SeedEngine) {
  const plan = { ...tenantPlan(), instances: WORLD_TENANT_INSTANCES, waiting: WORLD_TENANT_WAITING }
  const seeded = await seedC7TenantWorld(engine, plan)
  const definitionIds: Record<TenantDeploymentAlias, Id> = branded(
    seeded.definitionIds,
    DefinitionId,
  )
  const instanceIds: Record<TenantInstanceAlias, RunId> = branded(seeded.instanceIds, InstanceId)
  return { definitionIds, instanceIds, deploymentIds: seeded.deploymentIds }
}

/** The seeded engine of `suite`, as the seeds reach it. */
function seedEngineOf(suite: ContractSuite): C7SeedEngine {
  return { url: suite.url, send: (target, request) => fetch(target, request), wait }
}

/**
 * The chat cockpit's process route, flow, an activity's incidents and overview per tenant
 * (cockpit-tenants.test-support.ts, F17b), the key alone read before and after the tenants came.
 */
async function cockpitTenantsApart(suite: ContractSuite): Promise<void> {
  const engine = seedEngineOf(suite)
  const before = await cockpitBeforeTenants(suite)
  const tenants = await deployTenantWorld(engine)
  try {
    await cockpitPerTenant(suite, before, tenants.definitionIds)
  } finally {
    await removeC7Deployments(engine, tenants.deploymentIds)
  }
}

/** The tenant laws over the server's wire, then the process screen feed in each tenant. */
async function tenantsApartOnEverySurface(suite: ContractSuite): Promise<void> {
  const engine = seedEngineOf(suite)
  const tenants = await seedTenantWorldWithInstances(engine)
  try {
    const harness = { runtime: suite.runtime, world: suite.world, tenantWorld: tenants }
    for (const law of ConformanceKit.tenantLaws()) await law.run(harness)
    const resolved = suite.resolve(C7_BOARD_ENGINE.engine)
    const south = await buildProcessScreenData(resolved, {
      process: WORLD_PROCESS.label,
      tenantId: WORLD_TENANT.south,
      version: 1,
    })
    expect(south.tenantId).toBe(WORLD_TENANT.south)
    expect(south.selected).toMatchObject({ tenantId: WORLD_TENANT.south, version: 1 })
    expect(south.versions.map(({ definition }) => definition.version)).toEqual([2, 1])
    const north = await buildProcessScreenData(resolved, {
      process: WORLD_PROCESS.dispatch,
      tenantId: WORLD_TENANT.north,
    })
    expect(north.calls).toEqual([
      expect.objectContaining({
        kind: "definition",
        definition: expect.objectContaining({
          id: tenants.definitionIds["north/label@1"],
          tenantId: WORLD_TENANT.north,
        }) as unknown,
      }),
    ])
  } finally {
    await removeC7Deployments(engine, tenants.deploymentIds)
  }
  await opensByItsKeyAlone(suite, engine)
}

export const TENANT_CASES: ReadonlyArray<
  readonly [string, (suite: ContractSuite) => Promise<void>]
> = [
  [
    "tenants: a key in two tenants is a process in each over the server's wire and its process screen feed, its instances and incidents filtered by tenant, a call resolved in its caller's tenant, a key in tenants alone opened by its key",
    tenantsApartOnEverySurface,
  ],
  [
    "tenants: the chat cockpit opens a key in two tenants per tenant, each its latest version and numbers, the key alone its process without a tenant as before the tenants came",
    cockpitTenantsApart,
  ],
]
